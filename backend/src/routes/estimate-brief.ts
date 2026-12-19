import { Router } from "express";
import { z } from "zod";
import { ESTIMATE_BRIEF_FIELD_LIMIT, ESTIMATE_BRIEF_TEXT_FIELDS, ESTIMATE_ROOM_BRIEF_FIELD_LIMIT } from "../contracts/estimate-brief.js";
import { authenticate } from "../middleware/auth.js";
import { requireOperation } from "../middleware/authorization.js";
import { validateBody, validateQuery } from "../middleware/validate.js";
import type { AuthService } from "../services/auth.service.js";
import { estimateBriefService } from "../services/estimate-brief.service.js";

const fields = (limit: number) => Object.fromEntries(ESTIMATE_BRIEF_TEXT_FIELDS.map(key => [key, z.string().trim().max(limit)]));
const room = z.object({ roomId: z.string().min(1).max(200), ...fields(ESTIMATE_ROOM_BRIEF_FIELD_LIMIT) }).strict();
const update = z.object({
  expectedEstimateVersion: z.number().int().safe().positive(),
  expectedVersion: z.number().int().safe().nonnegative(),
  scopeFingerprint: z.string().regex(/^[a-f0-9]{64}$/),
  ...fields(ESTIMATE_BRIEF_FIELD_LIMIT),
  rooms: z.array(room).refine(rows => new Set(rows.map(row => row.roomId)).size === rows.length, "Each room must be included once.")
}).strict();

export function createEstimateBriefRouter(auth: AuthService, service = estimateBriefService) {
  const router = Router();
  const authenticated = authenticate(auth);
  const path = "/estimates/:estimateId/brief";
  const noQuery = validateQuery(z.object({}).strict());
  router.get(path, authenticated, requireOperation("GET /estimates/:estimateId/brief"), noQuery, async (req, res, next) => {
    try { res.json({ data: await service.read(req.authenticatedUser!, String(req.params.estimateId)) }); }
    catch (error) { next(error); }
  });
  router.put(path, authenticated, requireOperation("PUT /estimates/:estimateId/brief"), noQuery, validateBody(update), async (req, res, next) => {
    try { res.json({ data: await service.save(req.authenticatedUser!, String(req.params.estimateId), req.body) }); }
    catch (error) { next(error); }
  });
  return router;
}
