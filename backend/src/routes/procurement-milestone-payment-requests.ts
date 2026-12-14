import { z } from "zod";
import { lcId, lcParse } from "../domain/procurement-lifecycle.js";
import { createProcurementMilestoneRequestPdfService } from "../services/procurement-milestone-request-pdf.service.js";
import { createProjectPurchaseOrderInvoiceAssessmentService } from "../services/project-purchase-order-invoice-assessment.service.js";
import { Router } from "express";
import { authenticate } from "../middleware/auth.js";
import { requireOperation } from "../middleware/authorization.js";
import type { AuthService } from "../services/auth.service.js";
import type { AuditService } from "../services/audit.service.js";
import { createProcurementMilestonePaymentRequestsService } from "../services/procurement-milestone-payment-requests.service.js";
export function createProcurementMilestonePaymentRequestsRouter(auth: AuthService, audit: AuditService) {
  const router = Router(), protect = authenticate(auth), service = createProcurementMilestonePaymentRequestsService({ audit });
  for (const audience of ["procurement", "finance", "admin"] as const) {
    const path = `/${audience}/projects/:projectId/milestone-payment-requests`;
    router.get(`${path}/preparation`, protect, requireOperation(`GET ${path}/preparation` as Parameters<typeof requireOperation>[0]), async (req, res) => { res.set("Cache-Control", "private, no-store").json({ data: await service.preparation(req.authenticatedUser!, String(req.params.projectId), String(req.query.orderId ?? ""), String(req.query.milestoneId ?? "")) }); });
    router.get(`${path}/:requestId`, protect, requireOperation(`GET ${path}/:requestId` as Parameters<typeof requireOperation>[0]), async (req, res) => { res.set("Cache-Control", "private, no-store").json({ data: await service.detail(req.authenticatedUser!, String(req.params.projectId), String(req.params.requestId)) }); });
    router.get(path, protect, requireOperation(`GET ${path}` as Parameters<typeof requireOperation>[0]), async (req, res) => { res.set("Cache-Control", "private, no-store").json({ data: await service.list(req.authenticatedUser!, String(req.params.projectId), req.query) }); });
  }
  router.get("/admin/milestone-payment-requests", protect, requireOperation("GET /admin/milestone-payment-requests"), async (req, res) => { res.set("Cache-Control", "private, no-store").json({ data: await service.list(req.authenticatedUser!, undefined, req.query) }); });
  router.post("/procurement/projects/:projectId/milestone-payment-requests", protect, requireOperation("POST /procurement/projects/:projectId/milestone-payment-requests"), async (req, res) => { res.json({ data: await service.command(req.authenticatedUser!, String(req.params.projectId), req.body) }); });
  const pdfService = createProcurementMilestoneRequestPdfService();
  const pdfQuery = z.object({ requestRevisionId: lcId, preparationDigest: z.string().regex(/^[a-f0-9]{64}$/u).optional(), sourceDigest: z.string().regex(/^[a-f0-9]{64}$/u).optional() }).strict();
  for (const audience of ["admin", "finance"] as const) {
    const path = `/${audience}/projects/:projectId/milestone-payment-requests/:requestId`;
    router.get(`${path}/purchase-order.pdf`, protect, requireOperation(`GET ${path}/purchase-order.pdf` as Parameters<typeof requireOperation>[0]), async (req, res) => {
      const pdf = await pdfService.pdf(req.authenticatedUser!, String(req.params.projectId), String(req.params.requestId), lcParse(pdfQuery, req.query));
      res.set({ "Cache-Control": "private, no-store", "Content-Type": "application/pdf", "X-Content-Type-Options": "nosniff", "Content-Disposition": `inline; filename="${pdf.filename.replace(/[^A-Za-z0-9._-]/gu, "_")}"`, "X-Request-Revision-Id": pdf.requestRevisionId, "X-Preparation-Digest": pdf.preparationDigest, "X-Source-Digest": pdf.sourceDigest }).send(pdf.bytes);
    });
    for (const [suffix, method] of [["decision", "decide"], ["approve-and-record", "approveAndRecord"], ["record-payment", "recordPayment"]] as const) {
      router.post(`${path}/${suffix}`, protect, requireOperation(`POST ${path}/${suffix}` as Parameters<typeof requireOperation>[0]), async (req, res) => {
        res.json({ data: await service[method](req.authenticatedUser!, String(req.params.projectId), String(req.params.requestId), req.body) });
      });
    }
  }
  const invoices = createProjectPurchaseOrderInvoiceAssessmentService({ audit });
  router.get("/admin/projects/:projectId/milestone-payment-requests/:requestId/invoice-assessment", protect, requireOperation("GET /admin/projects/:projectId/milestone-payment-requests/:requestId/invoice-assessment"), async (req, res) => {
    res.set("Cache-Control", "private, no-store").json({ data: await invoices.get(req.authenticatedUser!, "", { projectId: String(req.params.projectId), requestId: String(req.params.requestId) }) });
  });
  router.post("/admin/projects/:projectId/milestone-payment-requests/:requestId/invoice-assessment", protect, requireOperation("POST /admin/projects/:projectId/milestone-payment-requests/:requestId/invoice-assessment"), async (req, res) => {
    res.json({ data: await invoices.save(req.authenticatedUser!, "", req.body, { projectId: String(req.params.projectId), requestId: String(req.params.requestId) }) });
  });
  return router;
}
