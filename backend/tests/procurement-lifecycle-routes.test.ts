import express from "express";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createProcurementLifecycleRouter } from "../src/routes/procurement-lifecycle.js";
import { errorHandler } from "../src/middleware/errors.js";
import { lifecycleActor } from "./fixtures/procurement-lifecycle.js";
const command = vi.fn(async () => ({ recorded: true }));
const configureSchedule = vi.fn(async () => ({ projectId: "p", schedule: { intervalDays: 2 } }));
const services = { progress: { get: command }, payments: { command, list: vi.fn(async () => ({ items: [] })) }, readiness: { command }, lifecycle: { get: vi.fn(async () => ({ projectId: "p" })) }, inspections: { configureSchedule, list: command, record: command } } as any;
const auth = { authenticate: async (role: any) => lifecycleActor(`actor-${role}`, role) } as any;
const app = express(); app.use(express.json()); app.use(createProcurementLifecycleRouter(auth, services, 1024)); app.use(errorHandler);
beforeEach(() => vi.clearAllMocks());
describe("Procurement lifecycle namespace and action authorization", () => {
  it("passes the requested occurrence into review detail and PM inspection reads", async () => {
    await request(app).get("/procurement/projects/p/lifecycle/reviews/r?scopeId=item-a")
      .set("Authorization", "Bearer procurement").expect(200);
    expect(command).toHaveBeenCalledWith(expect.objectContaining({ role: "procurement" }), "p", "r", { scopeId: "item-a" });
    await request(app).get("/pm/projects/p/procurement-lifecycle/inspections?scopeId=item-b")
      .set("Authorization", "Bearer site_manager").expect(200);
    expect(command).toHaveBeenCalledWith(expect.objectContaining({ role: "site_manager" }), "p", { scopeId: "item-b" });
  });
  it.each([['procurement','finance_head'],['procurement','super_admin'],['finance','procurement'],['admin','finance_head']])("denies %s namespace to %s before service dispatch", async (prefix, role) => {
    const path = prefix === "procurement" ? "/procurement/projects/p/lifecycle/payments" : `/${prefix}/projects/p/procurement-lifecycle/payments`;
    expect((await request(app).post(path).set("Authorization", `Bearer ${role}`).send({ action: "record" })).status).toBe(403);
    expect(command).not.toHaveBeenCalled();
  });
  it("keeps privileged actions out of the payment-record endpoint", async () => {
    const response = await request(app).post("/finance/projects/p/procurement-lifecycle/payments").set("Authorization", "Bearer finance_head").send({ action: "reverse" });
    expect(response.status).toBe(400); expect(command).not.toHaveBeenCalled();
  });
  it("dispatches Admin reversals only through their registered override endpoint", async () => {
    const response = await request(app).post("/admin/projects/p/procurement-lifecycle/payment-reversals").set("Authorization", "Bearer super_admin").send({ action: "reverse", transactionId: "t" });
    expect(response.status).toBe(200); expect(command).toHaveBeenCalledWith(expect.objectContaining({ role: "super_admin" }), "p", { action: "reverse", transactionId: "t" });
  });
  it("does not let Admin submit Procurement readiness through a correction endpoint", async () => {
    const response = await request(app).post("/admin/projects/p/procurement-lifecycle/correction-requests").set("Authorization", "Bearer super_admin").send({ action: "submit" });
    expect(response.status).toBe(400); expect(command).not.toHaveBeenCalled();
  });
  it("dispatches the schedule command for Procurement with a private response", async () => {
    const path = "/procurement/projects/p/lifecycle/inspection-schedule";
    const input = { intervalDays: 2, ownerId: "actor-procurement" };
    await request(app).post(path).set("Authorization", "Bearer super_admin").send(input).expect(403);
    expect(configureSchedule).not.toHaveBeenCalled();
    await request(app).post(path).set("Authorization", "Bearer procurement").send(input)
      .expect(200).expect("Cache-Control", "private, no-store");
    expect(configureSchedule).toHaveBeenCalledWith(expect.objectContaining({ role: "procurement" }), "p", input);
  });
  it("allows PM inspections but denies other roles and broader lifecycle actions", async () => {
    const path = "/pm/projects/p/procurement-lifecycle/inspections";
    for (const role of ["procurement", "super_admin", "designer", "client", "finance_head"]) {
      await request(app).get(path).set("Authorization", `Bearer ${role}`).expect(403);
      await request(app).post(path).set("Authorization", `Bearer ${role}`).send({}).expect(403);
    }
    expect(command).not.toHaveBeenCalled();
    await request(app).get(path).set("Authorization", "Bearer site_manager").expect(200);
    await request(app).post(path).set("Authorization", "Bearer site_manager").send({ taskId: "current" }).expect(200);
    await request(app).post("/procurement/projects/p/lifecycle/inspection-schedule").set("Authorization", "Bearer site_manager").send({}).expect(403);
    await request(app).get("/procurement/projects/p/lifecycle").set("Authorization", "Bearer site_manager").expect(403);
    await request(app).get("/pm/projects/p/procurement-lifecycle/payments").set("Authorization", "Bearer site_manager").expect(404);
  });

});
