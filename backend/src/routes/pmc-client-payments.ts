import { Router } from "express";
import { authenticate } from "../middleware/auth.js";
import { requireOperation } from "../middleware/authorization.js";
import { uploadSingleFile } from "../middleware/upload.js";
import type { AuthService } from "../services/auth.service.js";
import type { AuditService } from "../services/audit.service.js";
import type { FileStorage } from "../storage/storage.js";
import { createPmcClientPaymentsService } from "../services/pmc-client-payments.service.js";
import { sendDownload } from "./estimate-client-responses.js";
export function createPmcClientPaymentsRouter(auth: AuthService, storage: FileStorage, audit: AuditService, maxUploadBytes: number) {
    const router = Router(), protect = authenticate(auth), service = createPmcClientPaymentsService({ storage, audit });
    router.get("/procurement/projects/:projectId/pmc-payments", protect, requireOperation("GET /procurement/projects/:projectId/pmc-payments"), async (req, res) => {
        res.set("Cache-Control", "private, no-store").json({ data: await service.list(req.authenticatedUser!, String(req.params.projectId), req.query) });
    });
    router.post("/procurement/projects/:projectId/pmc-payments/requests", protect, requireOperation("POST /procurement/projects/:projectId/pmc-payments/requests"), async (req, res) => {
        res.set("Cache-Control", "private, no-store").json({ data: await service.request(req.authenticatedUser!, String(req.params.projectId), req.body) });
    });
    router.get("/client/projects/:projectId/pmc-payments", protect, requireOperation("GET /client/projects/:projectId/pmc-payments"), async (req, res) => {
        res.set("Cache-Control", "private, no-store").json({ data: await service.list(req.authenticatedUser!, String(req.params.projectId), req.query) });
    });
    router.post("/client/projects/:projectId/pmc-payments/requests/:requestId/decision", protect, requireOperation("POST /client/projects/:projectId/pmc-payments/requests/:requestId/decision"), async (req, res) => {
        res.set("Cache-Control", "private, no-store").json({ data: await service.decide(req.authenticatedUser!, String(req.params.projectId), String(req.params.requestId), req.body) });
    });
    router.post("/client/projects/:projectId/pmc-payments/requests/:requestId/receipts", protect, requireOperation("POST /client/projects/:projectId/pmc-payments/requests/:requestId/receipts"), uploadSingleFile(maxUploadBytes, { fieldName: "receipt", maxFields: 7, allowedDetectedMimeTypes: new Set(["application/pdf", "image/jpeg", "image/png", "image/webp"]), fieldErrorKey: "receipt", allowedTypeMessage: "Choose a PDF, JPEG, PNG or WebP transaction receipt." }), async (req, res) => {
        res.set("Cache-Control", "private, no-store").json({ data: await service.submit(req.authenticatedUser!, String(req.params.projectId), String(req.params.requestId), req.body, req.validatedUpload!) });
    });
    router.post("/client/projects/:projectId/pmc-payments/orders/:orderId/receipts", protect, requireOperation("POST /client/projects/:projectId/pmc-payments/orders/:orderId/receipts"), uploadSingleFile(maxUploadBytes, { fieldName: "receipt", maxFields: 11, allowedDetectedMimeTypes: new Set(["application/pdf", "image/jpeg", "image/png", "image/webp"]), fieldErrorKey: "receipt", allowedTypeMessage: "Choose a PDF, JPEG, PNG or WebP transaction receipt." }), async (req, res) => {
        res.set("Cache-Control", "private, no-store").json({ data: await service.submitDirect(req.authenticatedUser!, String(req.params.projectId), String(req.params.orderId), req.body, req.validatedUpload!) });
    });
    router.get("/vendor/pmc-payments", protect, requireOperation("GET /vendor/pmc-payments"), async (req, res) => {
        res.set("Cache-Control", "private, no-store").json({ data: await service.list(req.authenticatedUser!, undefined, req.query) });
    });
    router.post("/vendor/pmc-payments/receipts/:receiptId/acknowledge", protect, requireOperation("POST /vendor/pmc-payments/receipts/:receiptId/acknowledge"), async (req, res) => {
        res.set("Cache-Control", "private, no-store").json({ data: await service.acknowledge(req.authenticatedUser!, String(req.params.receiptId), req.body) });
    });
    router.get("/projects/:projectId/pmc-payments/receipts/:receiptId/file", protect, requireOperation("GET /projects/:projectId/pmc-payments/receipts/:receiptId/file"), async (req, res) => {
        const file = await service.file(req.authenticatedUser!, String(req.params.projectId), String(req.params.receiptId));
        res.set("Cache-Control", "private, no-store").set("X-Content-Type-Options", "nosniff");
        sendDownload(res, file);
    });
    return router;
}
