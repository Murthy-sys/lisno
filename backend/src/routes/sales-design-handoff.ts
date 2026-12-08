import { z } from "zod";
import { Router } from "express";
import { authenticate } from "../middleware/auth.js";
import { requireOperation } from "../middleware/authorization.js";
import { validateBody, validateQuery } from "../middleware/validate.js";
import type { AuthService } from "../services/auth.service.js";
import { handoffSaveSchema, handoffVersionSchema, type createSalesDesignHandoffService } from "../services/sales-design-handoff.service.js";

export function createSalesDesignHandoffRouter(auth: AuthService, service: ReturnType<typeof createSalesDesignHandoffService>) {
  const router = Router();
  const authorized = authenticate(auth);
  router.get("/sales-design-handoffs", authorized, requireOperation("GET /sales-design-handoffs"),
    validateQuery(z.object({ limit: z.coerce.number().int().min(1).max(100).default(25), offset: z.coerce.number().int().nonnegative().safe().default(0) }).strict()), async (request, response) => {
      const data = await service.list(request.authenticatedUser!, response.locals.validatedQuery);
      response.set("Cache-Control", "private, no-store").json({ data });
    });
  router.get("/estimates/:estimateId/sales-design-handoff", authorized, requireOperation("GET /estimates/:estimateId/sales-design-handoff"), async (request, response) => {
    const data = await service.read(request.authenticatedUser!, { estimateId: String(request.params.estimateId) });
    response.set("Cache-Control", "private, no-store").json({ data });
  });
  router.put("/estimates/:estimateId/sales-design-handoff", authorized, requireOperation("PUT /estimates/:estimateId/sales-design-handoff"), validateBody(handoffSaveSchema), async (request, response) => {
    const data = await service.save(request.authenticatedUser!, String(request.params.estimateId), request.body);
    response.set("Cache-Control", "private, no-store").json({ data });
  });
  router.get("/projects/:projectId/sales-design-handoff", authorized, requireOperation("GET /projects/:projectId/sales-design-handoff"), async (request, response) => {
    const data = await service.read(request.authenticatedUser!, { projectId: String(request.params.projectId) });
    response.set("Cache-Control", "private, no-store").json({ data });
  });
  router.post("/projects/:projectId/sales-design-handoff", authorized, requireOperation("POST /projects/:projectId/sales-design-handoff"), validateBody(handoffVersionSchema), async (request, response) => {
    const data = await service.acknowledge(request.authenticatedUser!, String(request.params.projectId), request.body);
    response.set("Cache-Control", "private, no-store").json({ data });
  });
  return router;
}
