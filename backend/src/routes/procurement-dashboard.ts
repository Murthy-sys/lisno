import { Router } from "express";
import { authenticate } from "../middleware/auth.js";
import { requireOperation } from "../middleware/authorization.js";
import type { AuthService } from "../services/auth.service.js";
import type { ProcurementDashboardService } from "../services/procurement-dashboard.service.js";
import { chatActorFromAuthenticatedRequest } from "../services/project-chat-authentication.js";

export function createProcurementDashboardRouter(auth: AuthService, service: ProcurementDashboardService): Router {
  const router = Router();
  router.get("/procurement/dashboard", authenticate(auth), requireOperation("GET /procurement/dashboard"),
    async (request, response, next) => {
      try {
        const data = await service.get(request.authenticatedUser!, chatActorFromAuthenticatedRequest(request));
        response.set("Cache-Control", "private, no-store").json({ data });
      } catch (error) {
        next(error);
      }
    });
  return router;
}
