import { INITIATION_NEXT_ACTION_TYPES, LEAD_TEMPERATURES } from "../contracts/project-initiation.js";
import { leadSiteColumnsShape, projectInitiationMetadataShape } from "../domain/project-initiation-metadata.js";
import { assignSales, salesAssignmentSchema } from "../services/sales-assignment.service.js";
import { Router } from "express";
import { z } from "zod";
import { cityNameSchema } from "../domain/procurement-city.js";

import { authenticate } from "../middleware/auth.js";
import { requireOperation } from "../middleware/authorization.js";
import { paginatedEnvelope, paginationShape } from "../middleware/pagination.js";
import { validateBody, validateQuery } from "../middleware/validate.js";
import type { AdminProjectService } from "../services/admin-project.service.js";
import type { AuthService } from "../services/auth.service.js";

const initiationSchema = z.object({
  ...projectInitiationMetadataShape,
  ...leadSiteColumnsShape,
  // The panel sends every optional value, using null or [] for "not captured".
  roomsInScope: projectInitiationMetadataShape.roomsInScope.nullable().transform(value => value ?? []),
  // Required at creation; every failure reads as the same field message.
  leadTemperature: z.enum(LEAD_TEMPERATURES, { errorMap: () => ({ message: "Choose the lead temperature." }) }),
  nextActionType: z.enum(INITIATION_NEXT_ACTION_TYPES, { errorMap: () => ({ message: "Choose the next action." }) }),
  initiationKey: z.string().regex(/^[A-Za-z0-9_-]{8,128}$/).optional(),
  clientName: z.string().trim().min(1),
  clientEmail: z.string().trim().email(),
  clientMobile: z.string().trim().min(1),
  projectName: z.string().trim().min(1),
  location: z.string().trim().min(1).optional(),
  cityName: cityNameSchema.nullable().optional(),
  propertyType: z.string().trim().min(1),
  source: z.string().trim().min(1).max(200).optional(),
  budgetMin: z.number().nonnegative().optional(),
  budgetMax: z.number().nonnegative().optional(),
  nextActionAt: z.string().datetime({ offset: true }),
  estimatorId: z.string().trim().min(1).optional(),
  salesManagerId: z.string().trim().min(1).optional(),
  projectManagerDefaultVersion: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER).optional()
}).strict().refine((value) => value.budgetMin === undefined || value.budgetMax === undefined || value.budgetMax >= value.budgetMin, {
  path: ["budgetMax"],
  message: "Maximum budget must be at least the minimum budget."
});

const listQuerySchema = z.object({
  ...paginationShape,
  status: z.enum(["planning", "active", "on_hold", "completed"]).optional(),
  search: z.string().trim().max(120).default(""),
  sort: z.enum(["newest", "name_asc", "name_desc"]).default("newest")
}).strict();
const estimatorQuerySchema = z.object({
  search: z.string().trim().max(100).default(""),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  offset: z.coerce.number().int().min(0).default(0)
}).strict();

export function createAdminProjectsRouter(
  auth: AuthService,
  service: AdminProjectService
): Router {
  const router = Router();
  const protectedRoute = authenticate(auth);

  router.get(
    "/admin/projects",
    protectedRoute,
    requireOperation("GET /admin/projects"),
    validateQuery(listQuerySchema),
    async (request, response, next) => {
      try {
        const input = response.locals.validatedQuery;
        const page = await service.list(request.authenticatedUser!, input);
        response.json({
          data: {
            ...paginatedEnvelope(page, { limit: input.limit, offset: input.offset }),
            statusCounts: page.statusCounts
          }
        });
      } catch (error) {
        next(error);
      }
    }
  );

  router.get(
    "/admin/estimators",
    protectedRoute,
    requireOperation("GET /admin/estimators"),
    validateQuery(estimatorQuerySchema),
    async (request, response, next) => {
      try {
        const { search, ...pagination } = response.locals.validatedQuery;
        response.json({
          data: paginatedEnvelope(
            await service.estimators(request.authenticatedUser!, search, pagination),
            pagination
          )
        });
      } catch (error) {
        next(error);
      }
    }
  );

  router.get(
    "/admin/sales-managers",
    protectedRoute,
    requireOperation("GET /admin/sales-managers"),
    validateQuery(estimatorQuerySchema),
    async (request, response, next) => {
      try {
        const { search, ...pagination } = response.locals.validatedQuery;
        response.json({
          data: paginatedEnvelope(
            await service.salesManagers(request.authenticatedUser!, search, pagination),
            pagination
          )
        });
      } catch (error) {
        next(error);
      }
    }
  );

  router.post(
    "/admin/projects",
    protectedRoute,
    requireOperation("POST /admin/projects"),
    validateBody(initiationSchema),
    async (request, response, next) => {
      try {
        response.status(201).json({
          data: await service.initiate(request.authenticatedUser!, request.body)
        });
      } catch (error) {
        next(error);
      }
    }
  );

  router.get(
    "/admin/projects/:projectId",
    protectedRoute,
    requireOperation("GET /admin/projects/:projectId"),
    async (request, response, next) => {
      try {
        response.json({
          data: await service.get(
            request.authenticatedUser!,
            request.params.projectId as string
          )
        });
      } catch (error) {
        next(error);
      }
    }
  );

  router.put(
    "/admin/projects/:projectId/sales-owner", protectedRoute,
    requireOperation("PUT /admin/projects/:projectId/sales-owner"),
    validateBody(salesAssignmentSchema),
    async (request, response, next) => {
      try {
        response.json({ data: await assignSales(request.authenticatedUser!, request.params.projectId as string, request.body) });
      } catch (error) { next(error); }
    }
  );
  return router;
}
