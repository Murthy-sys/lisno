import { afterEach, describe, expect, it, vi } from "vitest";
import express from "express";
import request from "supertest";
import { createApp } from "../src/app.js";
import { errorHandler } from "../src/middleware/errors.js";
import type { AuthService } from "../src/services/auth.service.js";
import * as baskets from "../src/services/procurement-basket.service.js";
import * as enquiries from "../src/services/procurement-basket-enquiry.service.js";
import * as catalogue from "../src/routes/ai-estimator-knowledge-admin.js";
import * as estimates from "../src/routes/estimates.js";

afterEach(() => vi.restoreAllMocks());

describe("material engine application composition", () => {
  it.each([true, false])("reports workbook availability with service present: %s", async available => {
    const auth = { authenticate: async () => ({ id: "buyer", name: "Buyer", email: "buyer@example.test", role: "procurement" }) } as unknown as AuthService;
    const app = express();
    app.use(catalogue.createAiEstimatorKnowledgeAdminRouter(auth, {
      reference: { listBaskets: async () => ({ items: [], total: 0 }) },
      materialEngineEnabled: true,
      ...(available ? { materialWorkbook: {} } : {})
    } as unknown as catalogue.AiEstimatorKnowledgeAdminRouterServices));
    app.use(errorHandler);
    const response = await request(app).get("/procurement/material-configuration/baskets")
      .set("Authorization", "Bearer test").expect(200);
    expect(response.body.data.materialWorkbookEnabled).toBe(available);
  });

  it.each([
    { override: undefined, enabled: true },
    { override: true, enabled: true },
    { override: false, enabled: false }
  ])("wires every consumer consistently with override $override", ({ override, enabled }) => {
    const basketFactory = vi.spyOn(baskets, "createProcurementBasketService");
    const enquiryFactory = vi.spyOn(enquiries, "createProcurementBasketEnquiryService");
    const catalogueFactory = vi.spyOn(catalogue, "createAiEstimatorKnowledgeAdminRouter");
    const estimateFactory = vi.spyOn(estimates, "createEstimatesRouter");

    createApp({
      auth: { jwtSecret: "material-composition-test-secret", jwtExpiresInSeconds: 900 },
      ...(override === undefined ? {} : { materialEngineEnabled: override })
    });

    expect(basketFactory).toHaveBeenCalledExactlyOnceWith(enabled);
    expect(enquiryFactory.mock.calls[0]?.[0]?.materialEngineEnabled).toBe(enabled);
    expect(catalogueFactory.mock.calls[0]?.[1].materialEngineEnabled).toBe(enabled);
    expect(catalogueFactory.mock.calls[0]?.[1].materialWorkbook).toBeDefined();
    expect(estimateFactory.mock.calls[0]?.[9]).toBe(enabled);
  });
});
