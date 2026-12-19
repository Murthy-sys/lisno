import express from "express";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { errorHandler } from "../src/middleware/errors.js";
import { createEstimateItemReviewRouter } from "../src/routes/estimate-item-reviews.js";
import type { AuthService } from "../src/services/auth.service.js";

const base = "/api/v1/estimate-item-reviews";
const sales = { Authorization: "Bearer estimator_sales" };
const admin = { Authorization: "Bearer super_admin" };
const price = { expectedEstimateVersion: 4, idempotencyKey: "request", kind: "price", lineId: "line" };
const decision = { expectedVersion: 1, idempotencyKey: "command" };
function setup() {
  const auth = { authenticate: async (role: string) => ({ id: "actor", role, name: "Synthetic", email: "actor@example.test" }) };
  const service = { list: vi.fn(), inbox: vi.fn(), request: vi.fn(), decide: vi.fn(), withdraw: vi.fn() };
  const app = express().use(express.json()).use("/api/v1", createEstimateItemReviewRouter(auth as AuthService, service)).use(errorHandler);
  return { app, service };
}

describe("item review routes", () => {
  it("binds Sales to personal operations and Super Admin to the review inbox", async () => {
    const { app, service } = setup();
    await request(app).get(base + "/estimates/est").set(sales).expect(200);
    await request(app).get(base + "/inbox").set(admin).expect(200);
    expect(service.inbox).toHaveBeenCalledWith(expect.objectContaining({ role: "super_admin" }), { limit: 50, offset: 0 });
    await request(app).post(base + "/estimates/est/requests").set(sales).send(price).expect(200);
    await request(app).post(base + "/requests/req/decision").set(admin).send({ ...decision, decision: "approve" }).expect(200);
    await request(app).post(base + "/requests/req/withdraw").set(sales).send(decision).expect(200);
    await request(app).get(base + "/estimates/est").set(admin).expect(403);
    for (const role of ["estimator_sales", "designer", "client"]) {
      const headers = { Authorization: "Bearer " + role };
      await request(app).get(base + "/inbox").set(headers).expect(403);
      await request(app).post(base + "/requests/req/decision").set(headers).send({ ...decision, decision: "approve" }).expect(403);
    }
    expect(service.decide).toHaveBeenCalledTimes(1);
  });

  it("rejects forged prices, identity fields, missing reasons and unsupported match data", async () => {
    const { app, service } = setup();
    for (const patch of [{ ratePaise: 100 }, { price: {} }, { status: "approved" }, { actorId: "other" }, { expectedEstimateVersion: 0 }]) {
      await request(app).post(base + "/estimates/est/requests").set(sales).send({ ...price, ...patch }).expect(400);
    }
    for (const patch of [{ decision: "reject" }, { decision: "decline", reason: " " }, { decision: "approve", ratePaise: 250 },
      { decision: "approve", mainLineId: "other" }, { decision: "match" }]) {
      await request(app).post(base + "/requests/req/decision").set(admin).send({ ...decision, ...patch }).expect(400);
    }
    expect(service.decide).not.toHaveBeenCalled();
    expect(service.request).not.toHaveBeenCalled();
  });
});
