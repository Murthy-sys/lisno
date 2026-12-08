import { Router } from "express";
import { authenticate } from "../middleware/auth.js";
import { requireOperation } from "../middleware/authorization.js";
import { ApiError } from "../middleware/errors.js";
import { consumeChatMultipart } from "../middleware/project-chat-upload.js";
import { validateBody } from "../middleware/validate.js";
import { materialSignoffCommandSchema } from "../domain/material-signoff.js";
import { materialSignoffTemplateInputSchema, materialSignoffTemplatePublishSchema } from "../domain/material-signoff-template.js";
import { MaterialSignoffEventModel } from "../models/MaterialSignoff.js";
import { ProjectWorkflowTaskModel } from "../models/ProjectWorkflowTask.js";
import type { AuditService } from "../services/audit.service.js";
import type { AuthService } from "../services/auth.service.js";
import type { createMaterialSignoffService } from "../services/material-signoff.service.js";
import type { createMaterialSignoffAttachments } from "../services/material-signoff-attachments.service.js";
import { assignedMaterialProcurementTasks, readMaterialSignoffSource } from "../services/material-signoff-source.service.js";
import { listMaterialSignoffTemplates, publishMaterialSignoffTemplate, saveMaterialSignoffTemplate } from "../services/material-signoff-template.service.js";

const base = "/projects/:projectId/material-signoff";
const attachments = `${base}/attachments`;

export function createMaterialSignoffRouter(
  auth: AuthService,
  service: ReturnType<typeof createMaterialSignoffService>,
  files: ReturnType<typeof createMaterialSignoffAttachments>,
  audit: AuditService,
  maxUploadBytes: number
) {
  const router = Router();
  const protect = authenticate(auth);
  router.get(base, protect, requireOperation("GET /projects/:projectId/material-signoff"), async (req, res) => {
    res.set("Cache-Control", "private, no-store").json({ data: await service.read(String(req.params.projectId), req.authenticatedUser!) });
  });
  router.post(`${base}/actions`, protect, requireOperation("POST /projects/:projectId/material-signoff/actions"),
    validateBody(materialSignoffCommandSchema), async (req, res) => {
      res.set("Cache-Control", "private, no-store").json({ data: await service.act(String(req.params.projectId), req.authenticatedUser!, req.body) });
    });
  router.get(`${base}/items/:itemKey/history`, protect, requireOperation("GET /projects/:projectId/material-signoff/items/:itemKey/history"), async (req, res) => {
    const before = req.query.before === undefined ? undefined : Number(req.query.before);
    if (before !== undefined && (!Number.isSafeInteger(before) || before < 1)) {
      throw new ApiError(400, "VALIDATION_ERROR", "Choose a valid history version.");
    }
    res.set("Cache-Control", "private, no-store").json({
      data: await service.history(String(req.params.projectId), req.authenticatedUser!, String(req.params.itemKey), before)
    });
  });
  router.post(attachments, protect, requireOperation("POST /projects/:projectId/material-signoff/attachments"), async (req, _res, next) => {
    const view = await readMaterialSignoffSource(String(req.params.projectId), req.authenticatedUser!);
    if (view.status !== "available" && !(req.authenticatedUser!.role === "designer" && view.projectChecklistEnabled)) {
      throw new ApiError(409, "MATERIAL_SIGNOFF_UNAVAILABLE", "Material sign-off is not open for review.");
    }
    next();
  }, async (req, res) => {
    const data = await consumeChatMultipart(req, { sizeBytes: maxUploadBytes, signal: AbortSignal.timeout(45_000) },
      async ({ source, filename, mimeType, signal, multipartComplete }) => {
        const chunks: Buffer[] = [];
        for await (const chunk of source) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
        await multipartComplete;
        return files.save(String(req.params.projectId), req.authenticatedUser!, { data: Buffer.concat(chunks), filename, mimeType, signal });
      });
    res.status(201).set("Cache-Control", "private, no-store").json({ data });
  });
  router.get(`${attachments}/:attachmentId`, protect, requireOperation("GET /projects/:projectId/material-signoff/attachments/:attachmentId"), async (req, res) => {
    const id = String(req.params.attachmentId);
    const projectId = String(req.params.projectId);
    const actor = req.authenticatedUser!;
    const file = await files.read(projectId, actor, id, async () => {
      return Boolean(await MaterialSignoffEventModel.exists({ projectId, attachmentIds: id, visibility: "project_staff" }));
    });
    res.set({ "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" })
      .attachment(file.filename).type(file.mimeType).send(file.bytes);
  });
  router.get("/procurement/material-signoffs", protect, requireOperation("GET /procurement/material-signoffs"), async (req, res) => {
    const actor = req.authenticatedUser!;
    if (actor.role !== "procurement") throw new ApiError(403, "FORBIDDEN", "Only assigned Procurement can review these requests.");
    const projectIds = await ProjectWorkflowTaskModel.distinct("projectId", { ...assignedMaterialProcurementTasks, assigneeUserId: actor.id });
    const entries = [];
    for (const projectId of projectIds) {
      try {
        const view = await service.read(projectId, actor);
        if (!view.batch || !view.handover && !view.items.some(item => !["draft", "pending_designer_signoff"].includes(item.status))) continue;
        const latestHistoricalSubmission = view.handover ? null : await MaterialSignoffEventModel.findOne({ projectId,
          action: { $in: ["submit_requirements", "submit_checklist"] } })
          .sort({ version: -1, _id: 1 }).select({ at: 1 }).lean();
        entries.push({ projectId, submittedAt: view.handover?.submittedAt ?? latestHistoricalSubmission?.at, projectName: view.projectName ?? "Project", designerName: view.designerName,
          status: view.batch.status, updatedAt: view.batch.updatedAt, materialCount: view.items.length });
      } catch (error) {
        if (!(error instanceof ApiError) || error.status !== 404) throw error;
      }
    }
    entries.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt) || a.projectId.localeCompare(b.projectId));
    res.set("Cache-Control", "private, no-store").json({ data: entries });
  });
  router.get("/material-signoff/templates", protect, requireOperation("GET /material-signoff/templates"), async (req, res) => {
    res.set("Cache-Control", "private, no-store").json({ data: await listMaterialSignoffTemplates(req.authenticatedUser!) });
  });
  router.put("/material-signoff/templates", protect, requireOperation("PUT /material-signoff/templates"), validateBody(materialSignoffTemplateInputSchema), async (req, res) => {
    res.json({ data: await saveMaterialSignoffTemplate(req.authenticatedUser!, req.body, audit) });
  });
  router.post("/material-signoff/templates/publish", protect, requireOperation("POST /material-signoff/templates/publish"), validateBody(materialSignoffTemplatePublishSchema), async (req, res) => {
    res.json({ data: await publishMaterialSignoffTemplate(req.authenticatedUser!, req.body, audit) });
  });
  return router;
}
