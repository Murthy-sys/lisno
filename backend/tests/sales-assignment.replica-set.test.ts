import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, it } from "vitest";
import { startMongoReplicaSet } from "./helpers/mongo-replica-set.js";
import { assignSales } from "../src/services/sales-assignment.service.js";
import { ProjectModel } from "../src/models/Project.js";
import { LeadModel } from "../src/models/Lead.js";
import { EstimateModel } from "../src/models/Estimate.js";
import { TaskModel } from "../src/models/Task.js";
import { ProjectWorkflowTaskModel } from "../src/models/ProjectWorkflowTask.js";
import { AuditEventModel } from "../src/models/AuditEvent.js";
import { UserModel } from "../src/models/User.js";

let db: Awaited<ReturnType<typeof startMongoReplicaSet>>;
const admin = { id: "admin", role: "super_admin", name: "Admin", email: "admin@example.invalid" } as const;
const projectId = "project";
const command = { leadId: "lead", expectedOwnerId: "a", ownerId: "b", reason: "Sales coverage", commandId: randomUUID(), confirmed: true } as const;

beforeAll(async () => {
  db = await startMongoReplicaSet("assignment");
  await UserModel.collection.insertMany(["a", "b", "c", "admin"].map(id => ({
    _id: id, role: id === "admin" ? "super_admin" : "estimator_sales", active: true, email: id + "@example.invalid"
  })) as never[]);
  await ProjectModel.collection.insertOne({ _id: projectId, assignedEstimatorId: "a", status: "active" } as never);
  await LeadModel.collection.insertOne({ _id: "lead", projectId, ownerId: "a", createdAt: new Date("2025-01-01") } as never);
  await EstimateModel.collection.insertOne({ _id: "estimate", projectId, leadId: "lead", ownerId: "a" } as never);
  await ProjectWorkflowTaskModel.collection.insertOne({ _id: "sales", projectId, assigneeRole: "estimator_sales", assigneeUserId: "a", status: "open", version: 1 } as never);
  await TaskModel.collection.insertMany(["completed","in_progress"].map(status => ({ _id: status, projectId, status, ownerId: "a" })) as never[]);
}, 60000);
afterAll(async () => { await db?.stop(); });

it("rejects invalid actors and recipients without writing", async () => {
  await expect(assignSales({ ...admin, role: "estimator_sales" }, projectId, command)).rejects.toMatchObject({ code: "FORBIDDEN" });
  await expect(assignSales(admin, projectId, { ...command, ownerId: "admin" })).rejects.toMatchObject({ code: "INVALID_SALES_OWNER" });
  expect(await AuditEventModel.countDocuments()).toBe(0);
});
it("moves active work once, preserves completed work and handles return transfers", async () => {
  const result = await assignSales(admin, projectId, command);
  expect(await assignSales(admin, projectId, command)).toEqual(result);
  expect(await AuditEventModel.countDocuments()).toBe(1);
  expect(await ProjectModel.findById(projectId)).toMatchObject({ assignedEstimatorId: "b" });
  expect(await LeadModel.findById("lead")).toMatchObject({ ownerId: "b" });
  expect(await EstimateModel.findById("estimate")).toMatchObject({ ownerId: "b" });
  expect(await TaskModel.findById("completed")).toMatchObject({ ownerId: "a" });
  expect(await TaskModel.findById("in_progress")).toMatchObject({ ownerId: "b" });
  expect(await ProjectWorkflowTaskModel.findById("sales")).toMatchObject({ assigneeUserId: "b", version: 2 });
  await expect(assignSales(admin, projectId, { ...command, ownerId: "c" })).rejects.toMatchObject({ code: "SALES_ASSIGNMENT_CONFLICT" });
  await assignSales(admin, projectId, { ...command, expectedOwnerId: "b", ownerId: "a", commandId: randomUUID() });
  await assignSales(admin, projectId, command);
  expect(await LeadModel.findById("lead")).toMatchObject({ ownerId: "a" });
  expect(await AuditEventModel.countDocuments()).toBe(2);
});
it("serializes competing assignments", async () => {
  const results = await Promise.allSettled(["b", "c"].map(ownerId =>
    assignSales(admin, projectId, { ...command, ownerId, commandId: randomUUID() })));
  expect(results.filter(r => r.status === "fulfilled")).toHaveLength(1);
  expect(await AuditEventModel.countDocuments()).toBe(3);
});
