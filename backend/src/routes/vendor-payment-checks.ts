import { Router } from "express";
import { authenticate } from "../middleware/auth.js";
import { requireOperation } from "../middleware/authorization.js";
import type { AuthService } from "../services/auth.service.js";
import type { AuditService } from "../services/audit.service.js";
import type { FileStorage } from "../storage/storage.js";
import { createVendorPaymentChecksService } from "../services/vendor-payment-checks.service.js";
import { sendDownload } from "./estimate-client-responses.js";

export function createVendorPaymentChecksRouter(auth: AuthService, storage: FileStorage, audit: AuditService) {
  const router = Router(), protect = authenticate(auth), service = createVendorPaymentChecksService({ storage, audit });
  router.get("/vendor/payment-checks", protect, requireOperation("GET /vendor/payment-checks"), async (req, res) => {
    res.set("Cache-Control", "private, no-store").json({ data: await service.list(req.authenticatedUser!, req.query) });
  });
  router.post("/vendor/payment-checks/:transactionId/acknowledge", protect, requireOperation("POST /vendor/payment-checks/:transactionId/acknowledge"), async (req, res) => {
    res.set("Cache-Control", "private, no-store").json({ data: await service.acknowledge(req.authenticatedUser!, String(req.params.transactionId), req.body) });
  });
  router.get("/vendor/payment-checks/:transactionId/evidence/:evidenceId/file", protect, requireOperation("GET /vendor/payment-checks/:transactionId/evidence/:evidenceId/file"), async (req, res) => {
    const file = await service.file(req.authenticatedUser!, String(req.params.transactionId), String(req.params.evidenceId));
    res.set("Cache-Control", "private, no-store").set("X-Content-Type-Options", "nosniff"); sendDownload(res, file);
  });
  return router;
}
