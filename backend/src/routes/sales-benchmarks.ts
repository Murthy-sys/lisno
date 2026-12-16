import { Router } from "express";
import { z } from "zod";

import {
  HISTORICAL_DEAL_PROPERTY_TYPE_MAX_LENGTH,
  HISTORICAL_DEAL_SOURCE_MAX_LENGTH
} from "../contracts/lead-health.js";
import { authenticate } from "../middleware/auth.js";
import { requireOperation } from "../middleware/authorization.js";
import { validateBody, validateQuery } from "../middleware/validate.js";
import type { AuthService } from "../services/auth.service.js";
import type { SalesBenchmarksService } from "../services/sales-benchmarks.service.js";

const message = (text: string) => ({ errorMap: () => ({ message: text }) });

// Shape and size only, so one response can carry every rule the service finds: allowed values, date order,
// future dates and the Won/Lost rules are all checked there against the whole deal.
const dealShape = {
  outcome: z.string(message("Choose Won or Lost.")).max(20, "Choose Won or Lost."),
  source: z.string(message("Enter the source.")).max(HISTORICAL_DEAL_SOURCE_MAX_LENGTH + 100, `Use at most ${HISTORICAL_DEAL_SOURCE_MAX_LENGTH} characters.`),
  propertyType: z.string(message("Enter the property type.")).max(HISTORICAL_DEAL_PROPERTY_TYPE_MAX_LENGTH + 100, `Use at most ${HISTORICAL_DEAL_PROPERTY_TYPE_MAX_LENGTH} characters.`),
  budgetBand: z.string(message("Choose a budget band from the list.")).max(40, "Choose a budget band from the list.").nullable().optional(),
  stageDates: z.record(z.string().max(60), z.string(message("Enter a valid date.")).max(10, "Enter a valid date.").nullable(),
    message("Enter the date for at least one stage.")),
  closedDate: z.string(message("Enter the closed date.")).max(10, "Enter a valid date."),
  lostReason: z.string(message("Choose a lost reason from the list.")).max(40, "Choose a lost reason from the list.").nullable().optional(),
  dealValueRupees: z.number(message("Enter the deal value in whole rupees.")).nullable().optional()
};
const createSchema = z.object(dealShape).strict();
const updateSchema = z.object(dealShape).partial().strict();
const noQuery = z.object({}).strict();

export function createSalesBenchmarksRouter(input: { authService: AuthService; salesBenchmarks: SalesBenchmarksService }): Router {
  const router = Router();
  const authenticated = authenticate(input.authService);
  const service = input.salesBenchmarks;
  const id = (request: { params: Record<string, unknown> }) => String(request.params.id);

  router.get("/sales-benchmarks", authenticated, requireOperation("GET /sales-benchmarks"), validateQuery(noQuery),
    async (request, response, next) => {
      try {
        response.setHeader("Cache-Control", "no-store");
        response.json({ data: await service.benchmarks(request.authenticatedUser!) });
      } catch (error) { next(error); }
    });

  router.get("/historical-deals", authenticated, requireOperation("GET /historical-deals"), validateQuery(noQuery),
    async (request, response, next) => {
      try {
        response.setHeader("Cache-Control", "no-store");
        response.json({ data: await service.listHistoricalDeals(request.authenticatedUser!) });
      } catch (error) { next(error); }
    });

  router.post("/historical-deals", authenticated, requireOperation("POST /historical-deals"), validateBody(createSchema),
    async (request, response, next) => {
      try { response.status(201).json({ data: await service.createHistoricalDeal(request.authenticatedUser!, request.body) }); }
      catch (error) { next(error); }
    });

  router.patch("/historical-deals/:id", authenticated, requireOperation("PATCH /historical-deals/:id"), validateBody(updateSchema),
    async (request, response, next) => {
      try { response.json({ data: await service.updateHistoricalDeal(request.authenticatedUser!, id(request), request.body) }); }
      catch (error) { next(error); }
    });

  router.delete("/historical-deals/:id", authenticated, requireOperation("DELETE /historical-deals/:id"),
    async (request, response, next) => {
      try {
        // A JSON envelope, like every other mutation, so the shared web client can read the result.
        response.json({ data: await service.deleteHistoricalDeal(request.authenticatedUser!, id(request)) });
      } catch (error) { next(error); }
    });

  return router;
}
