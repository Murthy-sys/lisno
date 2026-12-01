import { Router } from "express";
import { z } from "zod";
import { customCostInputsSchema } from "../domain/estimate-custom-costing.js";
import { authenticate } from "../middleware/auth.js";
import { requireOperation } from "../middleware/authorization.js";
import { validateBody, validateQuery } from "../middleware/validate.js";
import type { AuthService } from "../services/auth.service.js";
import type { EstimateCustomCostingService } from "../services/estimate-custom-costing.service.js";

const key = z.string().trim().min(1).max(200);
const fingerprint = z.string().regex(/^[a-f0-9]{64}$/u);
const version = z.number().int().safe().nonnegative();
const page = z.object({ limit: z.coerce.number().int().min(1).max(100).default(20), offset: z.coerce.number().int().nonnegative().default(0) }).strict();
const lineCommand = z.object({ expectedAssignmentVersion: version, expectedSourceFingerprint: fingerprint,
  expectedLineVersion: version, idempotencyKey: key }).strict();

export function createEstimateCustomCostingRouter(auth: AuthService, service: EstimateCustomCostingService): Router {
  const router = Router(), authenticated = authenticate(auth);
  router.get("/estimates/:estimateId/custom-costing", authenticated, requireOperation("GET /estimates/:estimateId/custom-costing"),
    async (req, res, next) => { try { res.json({ data: await service.workspace(req.authenticatedUser!, String(req.params.estimateId)) }); } catch (error) { next(error); } });
  router.get("/estimates/:estimateId/custom-costing/designer-suggestions", authenticated, requireOperation("GET /estimates/:estimateId/custom-costing/designer-suggestions"),
    validateQuery(page.extend({ search: z.string().trim().max(200).optional() })),
    async (req, res, next) => { try { res.json({ data: await service.suggestions(req.authenticatedUser!, String(req.params.estimateId), res.locals.validatedQuery) }); } catch (error) { next(error); } });
  router.post("/estimates/:estimateId/custom-costing/requests", authenticated, requireOperation("POST /estimates/:estimateId/custom-costing/requests"),
    validateBody(z.object({ designerId: z.string().trim().min(1).max(500), expectedSourceRevision: fingerprint, expectedAssignmentVersion: version, idempotencyKey: key }).strict()),
    async (req, res, next) => { try { res.json({ data: await service.createRequest(req.authenticatedUser!, String(req.params.estimateId), req.body) }); } catch (error) { next(error); } });
  router.post("/estimates/:estimateId/custom-costing/requests/:requestId/cancel", authenticated, requireOperation("POST /estimates/:estimateId/custom-costing/requests/:requestId/cancel"),
    validateBody(z.object({ expectedVersion: version.min(1), idempotencyKey: key }).strict()),
    async (req, res, next) => { try { res.json({ data: await service.cancelRequest(req.authenticatedUser!, String(req.params.estimateId), String(req.params.requestId), req.body) }); } catch (error) { next(error); } });
  router.get("/designer/custom-costing-requests", authenticated, requireOperation("GET /designer/custom-costing-requests"),
    validateQuery(page.extend({ status: z.enum(["pending", "accepted", "declined", "cancelled"]).optional() })),
    async (req, res, next) => { try { res.json({ data: await service.inbox(req.authenticatedUser!, res.locals.validatedQuery) }); } catch (error) { next(error); } });
  router.get("/designer/custom-costing-history", authenticated, requireOperation("GET /designer/custom-costing-history"),
    validateQuery(page.extend({ action: z.enum(["approved", "changes_requested"]).optional() })),
    async (req, res, next) => { try { res.json({ data: await service.history(req.authenticatedUser!, res.locals.validatedQuery) }); } catch (error) { next(error); } });
  router.post("/designer/custom-costing-requests/:requestId/decision", authenticated, requireOperation("POST /designer/custom-costing-requests/:requestId/decision"),
    validateBody(z.object({ expectedVersion: version.min(1), decision: z.enum(["accept", "decline"]), note: z.string().trim().max(1000).optional(), idempotencyKey: key }).strict()
      .refine(value => value.decision === "decline" || value.note === undefined, { message: "Only decline decisions accept a note." })),
    async (req, res, next) => { try { res.json({ data: await service.decideRequest(req.authenticatedUser!, String(req.params.requestId), req.body) }); } catch (error) { next(error); } });
  router.put("/estimates/:estimateId/custom-costing/lines/:lineId", authenticated, requireOperation("PUT /estimates/:estimateId/custom-costing/lines/:lineId"),
    validateBody(lineCommand.extend({ costs: customCostInputsSchema })),
    async (req, res, next) => { try { res.json({ data: await service.saveDraft(req.authenticatedUser!, String(req.params.estimateId), String(req.params.lineId), req.body) }); } catch (error) { next(error); } });
  router.post("/estimates/:estimateId/custom-costing/lines/:lineId/decision", authenticated, requireOperation("POST /estimates/:estimateId/custom-costing/lines/:lineId/decision"),
    validateBody(lineCommand.extend({ decision: z.enum(["approve", "request_changes"]), note: z.string().trim().min(1).max(1000).optional(), costs: customCostInputsSchema.optional(), quantity: z.number().finite().positive().optional() })
      .refine(value => value.decision !== "request_changes" || !!value.note, { message: "Explain the changes required." })
      .refine(value => value.decision === "approve" || value.costs === undefined, { path: ["costs"], message: "Costs can only be submitted when approving." })
      .refine(value => value.quantity === undefined || value.decision === "approve" && value.costs !== undefined,
        { path: ["quantity"], message: "Quantity can only be submitted with a new approved cost." })),
    async (req, res, next) => { try { res.json({ data: await service.decideCost(req.authenticatedUser!, String(req.params.estimateId), String(req.params.lineId), req.body) }); } catch (error) { next(error); } });
  return router;
}
