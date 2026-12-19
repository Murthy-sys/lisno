import { Router } from "express";
import { z } from "zod";
import { KNOWLEDGE_MODE_TIERS } from "../domain/ai-estimator-knowledge-mode-tiers.js";
import { ESTIMATE_PRICING_MODES } from "../domain/estimate-mode-pricing.js";
import { authenticate } from "../middleware/auth.js";
import { requireOperation } from "../middleware/authorization.js";
import { validateBody, validateQuery } from "../middleware/validate.js";
import type { AuthService } from "../services/auth.service.js";
import { type createClaudeJobs, validateClaudeReview } from "../services/estimate-claude-jobs.js";

const fingerprint = z.string().regex(/^[a-f0-9]{64}$/);
const request = z.object({ fingerprint, idempotencyKey: z.string().trim().min(1).max(200), includePlan: z.boolean() }).strict();
export const claudeReviewCommand = z.object({ fingerprint, selections: z.array(z.object({
  index: z.number().int().safe().nonnegative(), quantity: z.number().finite().positive().max(Number.MAX_SAFE_INTEGER),
  basis: z.enum(["manual", "floor", "walls", "ceiling", "perimeter"]),
  pricingMode: z.enum(ESTIMATE_PRICING_MODES), modeTier: z.enum(KNOWLEDGE_MODE_TIERS)
}).strict()).min(1).max(100) }).strict();

export function createEstimateClaudeRouter(auth: AuthService, jobs: ReturnType<typeof createClaudeJobs>) {
  const router = Router();
  const authenticated = authenticate(auth);
  const path = "/estimates/:estimateId/claude-drafts";
  const noQuery = validateQuery(z.object({}).strict());
  router.get(path + "/preview", authenticated, requireOperation("GET /estimates/:estimateId/claude-drafts/preview"), noQuery,
    async (req, res, next) => {
      try { res.set("Cache-Control", "private, no-store").json({ data: await jobs.preview(req.authenticatedUser!, String(req.params.estimateId)) }); }
      catch (error) { next(error); }
    });
  router.post(path, authenticated, requireOperation("POST /estimates/:estimateId/claude-drafts"), noQuery, validateBody(request),
    async (req, res, next) => {
      try { res.json({ data: await jobs.start(req.authenticatedUser!, String(req.params.estimateId), req.body) }); }
      catch (error) { next(error); }
    });
  router.get(path + "/:jobId", authenticated, requireOperation("GET /estimates/:estimateId/claude-drafts/:jobId"), noQuery,
    async (req, res, next) => {
      try { res.set("Cache-Control", "private, no-store").json({ data: await jobs.status(req.authenticatedUser!, String(req.params.estimateId), String(req.params.jobId)) }); }
      catch (error) { next(error); }
    });
  router.post(path + "/:jobId/cancel", authenticated, requireOperation("POST /estimates/:estimateId/claude-drafts/:jobId/cancel"), noQuery,
    validateBody(z.object({}).strict()), async (req, res, next) => {
      try { res.json({ data: await jobs.cancel(req.authenticatedUser!, String(req.params.estimateId), String(req.params.jobId)) }); }
      catch (error) { next(error); }
    });
  router.post(path + "/:jobId/validate", authenticated, requireOperation("POST /estimates/:estimateId/claude-drafts/:jobId/validate"), noQuery,
    validateBody(claudeReviewCommand), async (req, res, next) => {
      try {
        await validateClaudeReview(req.authenticatedUser!, String(req.params.estimateId), String(req.params.jobId), req.body);
        res.json({ data: { valid: true } });
      } catch (error) { next(error); }
    });
  return router;
}
