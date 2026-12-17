import { Router } from "express";
import { authenticate } from "../middleware/auth.js";
import { requireOperation } from "../middleware/authorization.js";
import type { AuthService } from "../services/auth.service.js";
import type { AuditService } from "../services/audit.service.js";
import { readSalesFeedback, submitSalesFeedback } from "../services/sales-feedback.service.js";

export function createSalesFeedbackRouter(authService: AuthService, audit: AuditService) {
  const router = Router();
  const authenticated = authenticate(authService);
  const path = "/client/projects/:projectId/sales-feedback";
  router.get(path, authenticated, requireOperation("GET /client/projects/:projectId/sales-feedback"), async (req, res, next) => {
    try {
      res.set("Cache-Control", "private, no-store").json({ data: await readSalesFeedback(req.authenticatedUser!, String(req.params.projectId)) });
    } catch (error) { next(error); }
  });
  router.post(path, authenticated, requireOperation("POST /client/projects/:projectId/sales-feedback"), async (req, res, next) => {
    try {
      const data = await submitSalesFeedback(req.authenticatedUser!, String(req.params.projectId), req.body, audit);
      res.set("Cache-Control", "private, no-store").status(201).json({ data });
    } catch (error) { next(error); }
  });
  return router;
}
