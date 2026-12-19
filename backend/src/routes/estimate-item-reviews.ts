import { Router } from "express";
import { z } from "zod";
import { authenticate } from "../middleware/auth.js";
import { requireOperation } from "../middleware/authorization.js";
import { validateBody, validateQuery } from "../middleware/validate.js";
import type { AuthService } from "../services/auth.service.js";
import { estimateItemReviews } from "../services/estimate-item-reviews.service.js";

const id = z.string().trim().min(1).max(200);
const version = z.number().int().safe().positive();
const requestFields = { expectedEstimateVersion: version, idempotencyKey: id };
const request = z.discriminatedUnion("kind", [
  z.object({ ...requestFields, kind: z.literal("price"), lineId: id }).strict(),
  z.object({ ...requestFields, kind: z.literal("missing"), roomId: id, description: z.string().trim().min(1).max(1000),
    query: z.string().trim().max(500).optional(), category: id.optional(), unit: id.optional(),
    quantity: z.number().finite().positive().max(Number.MAX_SAFE_INTEGER).optional() }).strict()
]);
const withdrawal = z.object({ expectedVersion: version, idempotencyKey: id }).strict();
const decision = withdrawal.extend({ decision: z.enum(["approve", "reject", "match", "wait", "decline"]),
  reason: z.string().trim().min(1).max(1000).optional(), mainLineId: id.optional() })
  .refine(body => !["reject", "decline"].includes(body.decision) || !!body.reason, { path: ["reason"], message: "Provide a reason for Sales." })
  .refine(body => (body.decision === "match") === !!body.mainLineId, { path: ["mainLineId"], message: "Only matches require an item." });
const page = z.object({ limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().safe().nonnegative().default(0) }).strict();

export function createEstimateItemReviewRouter(auth: AuthService, service = estimateItemReviews) {
  const router = Router();
  const authenticated = authenticate(auth);
  router.get("/estimate-item-reviews/estimates/:estimateId", authenticated,
    requireOperation("GET /estimate-item-reviews/estimates/:estimateId"), validateQuery(z.object({}).strict()),
    async (req, res, next) => {
      try { res.json({ data: await service.list(req.authenticatedUser!, String(req.params.estimateId)) }); }
      catch (error) { next(error); }
    });
  router.get("/estimate-item-reviews/inbox", authenticated,
    requireOperation("GET /estimate-item-reviews/inbox"), validateQuery(page),
    async (req, res, next) => {
      try { res.json({ data: await service.inbox(req.authenticatedUser!, res.locals.validatedQuery) }); }
      catch (error) { next(error); }
    });
  router.post("/estimate-item-reviews/estimates/:estimateId/requests", authenticated,
    requireOperation("POST /estimate-item-reviews/estimates/:estimateId/requests"), validateBody(request),
    async (req, res, next) => {
      try { res.json({ data: await service.request(req.authenticatedUser!, String(req.params.estimateId), req.body) }); }
      catch (error) { next(error); }
    });
  router.post("/estimate-item-reviews/requests/:requestId/decision", authenticated,
    requireOperation("POST /estimate-item-reviews/requests/:requestId/decision"), validateBody(decision),
    async (req, res, next) => {
      try { res.json({ data: await service.decide(req.authenticatedUser!, String(req.params.requestId), req.body) }); }
      catch (error) { next(error); }
    });
  router.post("/estimate-item-reviews/requests/:requestId/withdraw", authenticated,
    requireOperation("POST /estimate-item-reviews/requests/:requestId/withdraw"), validateBody(withdrawal),
    async (req, res, next) => {
      try { res.json({ data: await service.withdraw(req.authenticatedUser!, String(req.params.requestId), req.body) }); }
      catch (error) { next(error); }
    });
  return router;
}
