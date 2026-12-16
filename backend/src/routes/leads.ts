import { Router } from "express";
import { z } from "zod";
import { LEAD_STAGES } from "../contracts/lead-follow-up.js";
import { LEAD_TEMPERATURES } from "../contracts/project-initiation.js";
import { leadFollowUpBodySchema } from "../domain/lead-follow-up.js";
import { leadSiteColumnsShape, projectInitiationMetadataShape } from "../domain/project-initiation-metadata.js";
import { cityNameSchema } from "../domain/procurement-city.js";

import { authenticate } from "../middleware/auth.js";
import { requireOperation } from "../middleware/authorization.js";
import { paginatedEnvelope, paginationShape } from "../middleware/pagination.js";
import { validateBody, validateQuery } from "../middleware/validate.js";
import type { AuthService } from "../services/auth.service.js";
import type { LeadService } from "../services/lead.service.js";

const stages = LEAD_STAGES;
const LEAD_SORTS = ["health", "updated"] as const;
const nullableText = z.string().trim().min(1).nullable().optional();
const leadFields = z.object({ clientName: z.string().trim().min(1), clientEmail: z.string().trim().email(), clientMobile: z.string().trim().min(1), projectName: z.string().trim().min(1), location: z.string().trim().min(1), cityName: cityNameSchema.nullable().optional(), propertyType: z.string().trim().min(1), budgetMin: z.number().nonnegative().nullable().optional(), budgetMax: z.number().nonnegative().nullable().optional(), source: z.string().trim().min(1), nextAction: z.string().trim().min(1), nextActionAt: z.string().datetime({ offset: true }), ...leadSiteColumnsShape, targetHandoverAt: z.string().datetime({ offset: true }).nullable().optional(), notes: nullableText }).strict();
const budgetValid = (value: { budgetMin?: number | null; budgetMax?: number | null }) => value.budgetMin == null || value.budgetMax == null || value.budgetMax >= value.budgetMin;
const createSchema = leadFields.refine(budgetValid, { path: ["budgetMax"], message: "Maximum budget must be at least the minimum budget." });
// Site and scope values the owning Sales user may correct; null clears a value.
// The floor plan is absent on purpose: it changes only through its own endpoints.
const siteScopeFields = {
  siteAddress: projectInitiationMetadataShape.siteAddress,
  possessionDate: projectInitiationMetadataShape.possessionDate,
  roomsInScope: projectInitiationMetadataShape.roomsInScope.nullable(),
  decisionMakers: projectInitiationMetadataShape.decisionMakers,
  referredByName: projectInitiationMetadataShape.referredByName,
  budgetBand: projectInitiationMetadataShape.budgetBand,
  leadTemperature: z.enum(LEAD_TEMPERATURES, { errorMap: () => ({ message: "Choose hot, warm or cold. The lead temperature cannot be cleared." }) }).optional()
};
const updateSchema = leadFields.partial().extend({ stage: z.enum(stages).optional(), ...siteScopeFields }).refine((value) => Object.keys(value).length > 0, { path: ["stage"], message: "Provide at least one lead change." }).refine(budgetValid, { path: ["budgetMax"], message: "Maximum budget must be at least the minimum budget." });
const listSchema = z.object({ ...paginationShape, search: z.string().trim().optional(), stage: z.enum(stages).optional(), sort: z.enum(LEAD_SORTS).optional() }).strict();

export function createLeadsRouter(
  auth: AuthService,
  leads: LeadService
): Router {
  const router = Router(); const protectedRoute = authenticate(auth);
  router.get("/leads", protectedRoute, requireOperation("GET /leads"), validateQuery(listSchema), async (req, res, next) => { try { const { limit, offset, search, stage, sort } = res.locals.validatedQuery; const pagination = { limit, offset }; res.json({ data: paginatedEnvelope(await leads.page(req.authenticatedUser!, { search, stage, sort }, pagination), pagination) }); } catch (error) { next(error); } });
  router.post("/leads", protectedRoute, requireOperation("POST /leads"), validateBody(createSchema), async (req, res, next) => { try { res.status(201).json({ data: await leads.create(req.authenticatedUser!, req.body) }); } catch (error) { next(error); } });
  router.get("/leads/:leadId", protectedRoute, requireOperation("GET /leads/:leadId"), async (req, res, next) => { try { res.json({ data: await leads.get(req.authenticatedUser!, req.params.leadId as string) }); } catch (error) { next(error); } });
  router.patch("/leads/:leadId", protectedRoute, requireOperation("PATCH /leads/:leadId"), validateBody(updateSchema), async (req, res, next) => { try { res.json({ data: await leads.update(req.authenticatedUser!, req.params.leadId as string, req.body) }); } catch (error) { next(error); } });
  router.get("/leads/:leadId/activities", protectedRoute, requireOperation("GET /leads/:leadId/activities"), validateQuery(z.object(paginationShape).strict()), async (req, res, next) => { try { const { limit, offset } = res.locals.validatedQuery; const items = await leads.listActivities(req.authenticatedUser!, req.params.leadId as string); res.json({ data: paginatedEnvelope({ items: items.slice(offset, offset + limit), total: items.length }, { limit, offset }) }); } catch (error) { next(error); } });
  router.post("/leads/:leadId/activities", protectedRoute, requireOperation("POST /leads/:leadId/activities"), validateBody(leadFollowUpBodySchema), async (req, res, next) => { try { res.status(201).json({ data: await leads.addActivity(req.authenticatedUser!, req.params.leadId as string, req.body) }); } catch (error) { next(error); } });
  return router;
}
