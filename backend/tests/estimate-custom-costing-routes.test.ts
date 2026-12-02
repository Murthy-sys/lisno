import express from "express";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { currentHumanOperation } from "../src/domain/operation-context.js";
import { ApiError, errorHandler } from "../src/middleware/errors.js";
import { createEstimateCustomCostingRouter } from "../src/routes/estimate-custom-costing.js";
import type { AuthService, PublicUser } from "../src/services/auth.service.js";
import type { EstimateCustomCostingService } from "../src/services/estimate-custom-costing.service.js";

const base = "/api/v1/estimates/estimate-a/custom-costing";
const source = "a".repeat(64);
const command = { expectedAssignmentVersion: 2, expectedSourceFingerprint: source, expectedLineVersion: 3, idempotencyKey: "cost-command" };
const requestInput = { designerId: "designer-b", expectedSourceRevision: source, expectedAssignmentVersion: 2, idempotencyKey: "request-command" };
const assignmentInput = { expectedVersion: 1, decision: "accept", idempotencyKey: "accept-command" };

function setup() {
  const service = {
    workspace: vi.fn(), suggestions: vi.fn(), createRequest: vi.fn(), cancelRequest: vi.fn(),
    inbox: vi.fn(), history: vi.fn(), decideRequest: vi.fn(), saveDraft: vi.fn(), decideCost: vi.fn()
  };
  for (const fn of Object.values(service)) fn.mockImplementation(async () => ({ operation: currentHumanOperation().key, saved: true }));
  const auth = { authenticate: async (role: string) => ({ id: `${role}-actor`, role, name: "Synthetic actor", email: "actor@example.test" } as PublicUser) };
  const app = express();
  app.use(express.json());
  app.use("/api/v1", createEstimateCustomCostingRouter(auth as AuthService, service as unknown as EstimateCustomCostingService));
  app.use(errorHandler);
  return { app, service };
}

const routes = [
  { method: "get", path: base, key: "GET /estimates/:estimateId/custom-costing", service: "workspace", role: "estimator_sales", args: ["estimate-a"] },
  { method: "get", path: `${base}/designer-suggestions?limit=2&offset=3&search=Riya`, key: "GET /estimates/:estimateId/custom-costing/designer-suggestions", service: "suggestions", role: "estimator_sales", args: ["estimate-a", { limit: 2, offset: 3, search: "Riya" }] },
  { method: "post", path: `${base}/requests`, key: "POST /estimates/:estimateId/custom-costing/requests", service: "createRequest", role: "super_admin", body: requestInput, args: ["estimate-a", requestInput] },
  { method: "post", path: `${base}/requests/request-b/cancel`, key: "POST /estimates/:estimateId/custom-costing/requests/:requestId/cancel", service: "cancelRequest", role: "designer", body: { expectedVersion: 1, idempotencyKey: "cancel" }, args: ["estimate-a", "request-b", { expectedVersion: 1, idempotencyKey: "cancel" }] },
  { method: "get", path: "/api/v1/designer/custom-costing-requests?status=accepted&limit=5&offset=10", key: "GET /designer/custom-costing-requests", service: "inbox", role: "designer", args: [{ status: "accepted", limit: 5, offset: 10 }] },
  { method: "get", path: "/api/v1/designer/custom-costing-history?action=approved&limit=3&offset=6", key: "GET /designer/custom-costing-history", service: "history", role: "designer", args: [{ action: "approved", limit: 3, offset: 6 }] },
  { method: "post", path: "/api/v1/designer/custom-costing-requests/request-b/decision", key: "POST /designer/custom-costing-requests/:requestId/decision", service: "decideRequest", role: "designer", body: assignmentInput, args: ["request-b", assignmentInput] },
  { method: "put", path: `${base}/lines/line-kitchen`, key: "PUT /estimates/:estimateId/custom-costing/lines/:lineId", service: "saveDraft", role: "designer", body: { ...command, costs: { kind: "unit", baseCostPaise: 125050 } }, args: ["estimate-a", "line-kitchen", { ...command, costs: { kind: "unit", baseCostPaise: 125050 } }] },
  { method: "post", path: `${base}/lines/line-kitchen/decision`, key: "POST /estimates/:estimateId/custom-costing/lines/:lineId/decision", service: "decideCost", role: "designer", body: { ...command, decision: "approve" }, args: ["estimate-a", "line-kitchen", { ...command, decision: "approve" }] }
] as const;

describe("custom costing HTTP boundary", () => {
  it.each(routes)("authenticates and marks $key while preserving stable IDs", async route => {
    const { app, service } = setup();
    const response = request(app)[route.method](route.path).set("Authorization", `Bearer ${route.role}`);
    if ("body" in route) response.send(route.body);
    const result = await response.expect(200);
    expect(result.body).toEqual({ data: { saved: true, operation: route.key } });
    expect(service[route.service]).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ id: `${route.role}-actor`, role: route.role }), ...route.args
    );
  });

  it.each(routes)("rejects anonymous and Client calls before $key reaches its service", async route => {
    const { app, service } = setup();
    for (const role of [null, "client", "procurement", "admin", "finance_head"]) {
      const response = request(app)[route.method](route.path);
      if (role) response.set("Authorization", `Bearer ${role}`);
      if ("body" in route) response.send(route.body);
      await response.expect(role ? 403 : 401);
    }
    expect(service[route.service]).not.toHaveBeenCalled();
  });

  it("denies Super Admin and Sales all personal Designer decisions and inbox reads", async () => {
    const { app, service } = setup();
    for (const route of routes.filter(row => ["inbox", "history", "decideRequest", "saveDraft", "decideCost"].includes(row.service))) {
      for (const role of ["super_admin", "estimator_sales"]) {
        const response = request(app)[route.method](route.path).set("Authorization", `Bearer ${role}`);
        if ("body" in route) response.send(route.body);
        await response.expect(403);
      }
      expect(service[route.service]).not.toHaveBeenCalled();
    }
  });

  it("rejects request identity injection, invalid source tokens and unsafe versions", async () => {
    const { app, service } = setup();
    for (const patch of [{ actorId: "another-sales" }, { projectId: "project-b" }, { approvedById: "designer-b" },
      { expectedSourceRevision: "bad" }, { expectedAssignmentVersion: -1 }, { expectedAssignmentVersion: 0.5 },
      { idempotencyKey: " " }, { designerId: " " }]) {
      await request(app).post(`${base}/requests`).set("Authorization", "Bearer estimator_sales").send({ ...requestInput, ...patch }).expect(400);
    }
    expect(service.createRequest).not.toHaveBeenCalled();
  });

  it("bounds list queries and prevents requesting another Designer's inbox", async () => {
    const { app, service } = setup();
    for (const query of ["designerId=designer-b", "limit=101", "offset=-1", "status=active", "limit=1.5"]) {
      await request(app).get(`/api/v1/designer/custom-costing-requests?${query}`).set("Authorization", "Bearer designer").expect(400);
    }
    for (const query of ["limit=101", "offset=-1", "projectId=project-b", `search=${"a".repeat(201)}`]) {
      await request(app).get(`${base}/designer-suggestions?${query}`).set("Authorization", "Bearer estimator_sales").expect(400);
    }
    expect(service.inbox).not.toHaveBeenCalled();
    expect(service.suggestions).not.toHaveBeenCalled();
  });

  it("bounds history queries and rejects actor selection and draft receipt filters", async () => {
    const { app, service } = setup();
    for (const query of ["designerId=designer-b", "estimateId=estimate-b", "limit=101", "offset=-1", "action=draft_saved", "action=accepted", "limit=1.5"]) {
      await request(app).get(`/api/v1/designer/custom-costing-history?${query}`).set("Authorization", "Bearer designer").expect(400);
    }
    expect(service.history).not.toHaveBeenCalled();
  });

  it("accepts incomplete private drafts but rejects ambiguous/unsafe money and duplicate components", async () => {
    const { app, service } = setup();
    const path = `${base}/lines/line-kitchen`;
    for (const costs of [{ kind: "unit", baseCostPaise: null }, { kind: "components", components: [{ componentId: "frame", laborCostPaise: null, materialCostPaise: 500 }] }]) {
      await request(app).put(path).set("Authorization", "Bearer designer").send({ ...command, costs }).expect(200);
    }
    for (const costs of [{ kind: "unit", baseCostPaise: -1 }, { kind: "unit", baseCostPaise: 1.25 },
      { kind: "unit", baseCostPaise: "100.00" }, { kind: "unit", baseCostPaise: Number.MAX_SAFE_INTEGER + 1 },
      { kind: "unit", baseCostPaise: 100, finalClientRatePaise: 200 }, { kind: "components", components: [] },
      { kind: "components", components: [{ componentId: "frame", laborCostPaise: 100, materialCostPaise: 200 }, { componentId: "frame", laborCostPaise: 100, materialCostPaise: 200 }] }]) {
      await request(app).put(path).set("Authorization", "Bearer designer").send({ ...command, costs }).expect(400);
    }
    expect(service.saveDraft).toHaveBeenCalledTimes(2);
  });

  it("accepts atomic price and quantity approval and rejects quantities outside that command", async () => {
    const { app, service } = setup();
    const path = `${base}/lines/line-kitchen/decision`;
    const savePrice = { ...command, decision: "approve", costs: { kind: "unit", baseCostPaise: 100 }, quantity: 2.5 };
    await request(app).post(path).set("Authorization", "Bearer designer").send(savePrice).expect(200);
    expect(service.decideCost).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ id: "designer-actor" }), "estimate-a", "line-kitchen", savePrice);
    service.decideCost.mockClear();
    for (const patch of [{ decision: "request_changes", note: "Review", costs: savePrice.costs },
      { decision: "approve", costs: { kind: "unit", baseCostPaise: -1 } },
      { decision: "approve", quantity: 2.5 }, { decision: "approve", costs: savePrice.costs, quantity: 0 },
      { decision: "request_changes", note: "Review", quantity: 2.5 },
      { decision: "approve", designerId: "designer-b" }, { decision: "request_changes" }, { decision: "request_changes", note: " " },
      { decision: "approve", expectedSourceFingerprint: "old" }, { decision: "approve", expectedLineVersion: -1 }]) {
      await request(app).post(path).set("Authorization", "Bearer designer").send({ ...command, ...patch }).expect(400);
    }
    const body = { ...command, decision: "request_changes", note: "Confirm the material thickness." };
    await request(app).post(path).set("Authorization", "Bearer designer").send(body).expect(200);
    expect(service.decideCost).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ id: "designer-actor" }), "estimate-a", "line-kitchen", body);
  });

  it("keeps failed ownership and stale-source errors intact without a success envelope", async () => {
    const { app, service } = setup();
    service.workspace.mockRejectedValue(new ApiError(404, "ESTIMATE_NOT_FOUND", "Estimate not found."));
    const hidden = await request(app).get(base).set("Authorization", "Bearer estimator_sales").expect(404);
    expect(hidden.body.data).toBeUndefined();
    service.decideCost.mockRejectedValue(new ApiError(409, "CUSTOM_COST_CONFLICT", "Refresh the current source."));
    const stale = await request(app).post(`${base}/lines/line-kitchen/decision`).set("Authorization", "Bearer designer").send({ ...command, decision: "approve" }).expect(409);
    expect(stale.body).toMatchObject({ error: { code: "CUSTOM_COST_CONFLICT" } });
    expect(stale.body.data).toBeUndefined();
  });
});
