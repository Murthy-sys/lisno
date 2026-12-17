import { Router } from "express";
import { z } from "zod";
import { isProjectCalendarDate } from "../contracts/project-initiation.js";
import { authenticate } from "../middleware/auth.js";
import { requireOperation } from "../middleware/authorization.js";
import { validateQuery } from "../middleware/validate.js";
import type { AppRepository } from "../repositories/types.js";
import type { AuthService } from "../services/auth.service.js";
import { salesPerformance } from "../services/sales-performance.service.js";
import { systemClock, type Clock } from "../services/workflow.js";

const day = z.string().refine(isProjectCalendarDate, "Choose a valid calendar date.").optional();
const filters = z.object({ from: day, to: day, employeeId: z.string().trim().min(1).max(200).optional() }).strict();
export function createSalesPerformanceRouter(input: {
  authService: AuthService;
  repository: AppRepository;
  clock?: Clock;
}) {
  const router = Router();
  router.get(
    "/sales-performance",
    authenticate(input.authService),
    requireOperation("GET /sales-performance"),
    validateQuery(filters),
    async (req, res, next) => {
      try {
        const data = await salesPerformance(
          input.repository,
          req.authenticatedUser!,
          res.locals.validatedQuery,
          (input.clock ?? systemClock)(),
        );
        res.set("Cache-Control", "private, no-store").json({ data });
      } catch (error) {
        next(error);
      }
    },
  );
  return router;
}
