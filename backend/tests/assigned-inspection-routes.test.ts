import express from "express";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createProcurementLifecycleRouter } from "../src/routes/procurement-lifecycle.js";
import { ApiError, errorHandler } from "../src/middleware/errors.js";
import { lifecycleActor } from "./fixtures/procurement-lifecycle.js";

const mocks = vi.hoisted(() => ({ guard: vi.fn(), tasks: vi.fn() }));
vi.mock("../src/services/assigned-inspection-access.service.js", () => ({ requireAssignedInspectionScope: mocks.guard }));
vi.mock("../src/services/procurement-inspection-tasks.service.js", () => ({ listScheduledInspectionTasks: mocks.tasks }));
vi.mock("../src/services/procurement-lifecycle/transaction.js", () => ({ lcTransaction: (work: (session: object) => unknown) => work({}) }));

const command = vi.fn(async () => ({ id: "followup" }));
const list = vi.fn(async () => ({ visits: [] }));
const services = { inspections: { list, record: command }, inspectionFollowup: { command } } as any;
const auth = { authenticate: async (role: any) => lifecycleActor(`actor-${role}`, role) } as any;
const app = express(); app.use(express.json()); app.use(createProcurementLifecycleRouter(auth, services, 1024)); app.use(errorHandler);
beforeEach(() => { vi.clearAllMocks(); mocks.guard.mockResolvedValue({}); mocks.tasks.mockResolvedValue([]); });

describe("Assigned inspector route isolation", () => {
  it.each(["site_manager", "designer"])("admits %s only through exact scoped inspector reads", async role => {
    await request(app).get("/inspector/projects/p/procurement-lifecycle/inspections?scopeId=scope-one").set("Authorization", `Bearer ${role}`).expect(200);
    expect(mocks.guard).toHaveBeenCalledWith(expect.objectContaining({ role }), "p", "scope-one", expect.anything());
    expect(list).toHaveBeenCalledWith(expect.objectContaining({ role }), "p", { scopeId: "scope-one" }, true);
    await request(app).get("/inspector/projects/p/procurement-lifecycle/inspections").set("Authorization", `Bearer ${role}`).expect(400);
  });
  it("rejects a different owner before dispatch", async () => {
    mocks.guard.mockRejectedValueOnce(new ApiError(404, "NOT_FOUND", "Inspection unavailable."));
    await request(app).post("/inspector/projects/p/procurement-lifecycle/inspections").set("Authorization", "Bearer designer").send({ scopeId: "other" }).expect(404);
    expect(command).not.toHaveBeenCalled();
  });
  it("does not grant inspectors Procurement commands or admit Admin to personal inspection routes", async () => {
    for (const role of ["procurement", "super_admin", "client", "finance_head"]) {
      await request(app).get("/inspector/inspection-tasks").set("Authorization", `Bearer ${role}`).expect(403);
    }
    for (const role of ["designer", "site_manager", "super_admin"]) {
      await request(app).post("/procurement/projects/p/lifecycle/inspection-schedule/escalate").set("Authorization", `Bearer ${role}`).send({}).expect(403);
    }
    expect(command).not.toHaveBeenCalled(); expect(mocks.tasks).not.toHaveBeenCalled();
  });
  it.each(["remind", "escalate", "reassign"])("dispatches %s with actor and immutable scope input", async action => {
    const input = { scopeId: "scope-one", taskId: "task-one", expectedVersion: 3 };
    await request(app).post(`/procurement/projects/p/lifecycle/inspection-schedule/${action}`).set("Authorization", "Bearer procurement").send(input).expect(200).expect("Cache-Control", "private, no-store");
    expect(command).toHaveBeenCalledWith(expect.objectContaining({ role: "procurement" }), "p", action, input);
  });
});
