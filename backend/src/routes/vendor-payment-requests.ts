import { Router } from "express";
import { authenticate } from "../middleware/auth.js";
import { requireOperation } from "../middleware/authorization.js";
import type { AuthService } from "../services/auth.service.js";
import type { AuditService } from "../services/audit.service.js";
import { createVendorPaymentRequestsService } from "../services/vendor-payment-requests.service.js";
export function createVendorPaymentRequestsRouter(auth: AuthService, audit: AuditService) {
  const router = Router(), protect = authenticate(auth), service = createVendorPaymentRequestsService({ audit });
  router.get("/vendor/payment-requests", protect, requireOperation("GET /vendor/payment-requests"), async (req, res) => {
    res.set("Cache-Control", "private, no-store").json({ data: await service.workspace(req.authenticatedUser!) });
  });
  router.post("/vendor/projects/:projectId/payment-requests", protect, requireOperation("POST /vendor/projects/:projectId/payment-requests"), async (req, res) => {
    res.set("Cache-Control", "private, no-store").json({ data: await service.request(req.authenticatedUser!, String(req.params.projectId), req.body) });
  });
  router.get("/finance/projects/:projectId/vendor-payment-requests", protect, requireOperation("GET /finance/projects/:projectId/vendor-payment-requests"), async (req, res) => {
    res.set("Cache-Control", "private, no-store").json({ data: await service.list(req.authenticatedUser!, String(req.params.projectId)) });
  });
  router.get("/procurement/projects/:projectId/vendor-payment-requests", protect, requireOperation("GET /procurement/projects/:projectId/vendor-payment-requests"), async (req, res) => {
    res.set("Cache-Control", "private, no-store").json({ data: await service.list(req.authenticatedUser!, String(req.params.projectId)) });
  });
  router.post("/finance/projects/:projectId/vendor-payment-requests/:requestId/decision", protect, requireOperation("POST /finance/projects/:projectId/vendor-payment-requests/:requestId/decision"), async (req, res) => {
    res.set("Cache-Control", "private, no-store").json({ data: await service.decide(req.authenticatedUser!, String(req.params.projectId), String(req.params.requestId), req.body) });
  });
  return router;
}
