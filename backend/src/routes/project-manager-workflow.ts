import { Router } from "express";
import { authenticate } from "../middleware/auth.js";
import { requireOperation } from "../middleware/authorization.js";
import type { AuthService } from "../services/auth.service.js";
import type { createPMWorkflowService } from "../services/project-manager/workflow.js";
import type { createWorkingCalendarService } from "../services/working-calendar.service.js";
import type { createPMHandoverDocuments } from "../services/project-manager/handover.js";
import type { createPMWorkflowQueryReader } from "../services/project-manager/workflow-query-read.js";

export function createPMWorkflowRouter(auth: AuthService, workflow: ReturnType<typeof createPMWorkflowService>, calendar: ReturnType<typeof createWorkingCalendarService>, documents: ReturnType<typeof createPMHandoverDocuments>, queries: ReturnType<typeof createPMWorkflowQueryReader>) {
  const router = Router();
  const protect = authenticate(auth);
  router.get("/projects/:projectId/pm/workflow/queries/:queryId", protect, requireOperation("GET /projects/:projectId/pm/workflow/queries/:queryId"), async (req, res, next) => {
    try { res.set("Cache-Control", "private, no-store").json({ data: await queries.read(req.authenticatedUser!, String(req.params.projectId), String(req.params.queryId)) }); } catch (error) { next(error); }
  });
  router.get("/projects/:projectId/pm/workflow/queries/:queryId/evidence/:evidenceId", protect, requireOperation("GET /projects/:projectId/pm/workflow/queries/:queryId/evidence/:evidenceId"), async (req, res, next) => {
    try {
      const file = await queries.evidence(req.authenticatedUser!, String(req.params.projectId), String(req.params.queryId), String(req.params.evidenceId));
      res.set({ "Cache-Control": "private, no-store", "Content-Type": file.mimeType, "X-Content-Type-Options": "nosniff", "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(file.filename)}` }).send(file.bytes);
    } catch (error) { next(error); }
  });
  router.get("/projects/:projectId/pm/workflow/handover/documents/:documentId", protect, requireOperation("GET /projects/:projectId/pm/workflow/handover/documents/:documentId"), async (req, res, next) => {
    try {
      const file = await documents.read(req.authenticatedUser!, String(req.params.projectId), String(req.params.documentId));
      res.set({ "Cache-Control": "private, no-store", "Content-Type": file.mimeType, "X-Content-Type-Options": "nosniff", "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(file.filename)}` });
      res.send(file.bytes);
    } catch (error) { next(error); }
  });
  router.get("/projects/:projectId/pm/workflow", protect, requireOperation("GET /projects/:projectId/pm/workflow"), async (req, res, next) => {
    try { res.set("Cache-Control", "private, no-store").json({ data: await workflow.read(req.authenticatedUser!, String(req.params.projectId)) }); } catch (error) { next(error); }
  });
  router.post("/projects/:projectId/pm/workflow", protect, requireOperation("POST /projects/:projectId/pm/workflow"), async (req, res, next) => {
    try { res.set("Cache-Control", "private, no-store").json({ data: await workflow.command(req.authenticatedUser!, String(req.params.projectId), req.body) }); } catch (error) { next(error); }
  });
  router.get("/admin/working-calendar", protect, requireOperation("GET /admin/working-calendar"), async (req, res, next) => {
    try { res.set("Cache-Control", "private, no-store").json({ data: await calendar.read(req.authenticatedUser!) }); } catch (error) { next(error); }
  });
  router.put("/admin/working-calendar", protect, requireOperation("PUT /admin/working-calendar"), async (req, res, next) => {
    try { res.set("Cache-Control", "private, no-store").json({ data: await calendar.update(req.authenticatedUser!, req.body) }); } catch (error) { next(error); }
  });
  return router;
}
