import mongoose from "mongoose";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { AuditEventModel } from "../src/models/AuditEvent.js";
import { AiEstimatorKnowledgeVendorModel } from "../src/models/AiEstimatorKnowledgeVendor.js";
import { ProjectModel } from "../src/models/Project.js";
import { ProjectPurchaseOrderModel } from "../src/models/ProjectPurchaseOrder.js";
import { ProjectPurchaseOrderRevisionModel } from "../src/models/ProjectPurchaseOrderRevision.js";
import { ProjectWorkflowTaskModel } from "../src/models/ProjectWorkflowTask.js";
import { UserModel } from "../src/models/User.js";
import { EstimateModel } from "../src/models/Estimate.js";
import { EstimateClientReviewRoundModel } from "../src/models/EstimateClientReviewRound.js";
import { VendorWorkAssignmentModel } from "../src/models/VendorWorkAssignment.js";
import { VendorExecutionStateModel } from "../src/models/VendorExecutionState.js";
import { VendorExecutionEventModel } from "../src/models/VendorExecutionEvent.js";
import { VendorExecutionReviewModel } from "../src/models/VendorExecutionReview.js";
import { createMemoryRepository } from "../src/repositories/memory.js";
import { createAuditService } from "../src/services/audit.service.js";
import type { PublicUser } from "../src/services/auth.service.js";
import { createVendorExecutionService } from "../src/services/vendor-execution.service.js";
import { startMongoReplicaSet } from "./helpers/mongo-replica-set.js";

vi.mock("../src/services/vendor-readiness.service.js", () => ({ vendorActivation: vi.fn(async (vendor: { status: string }) => ({ lifecycleStatus: vendor.status, effectiveStatus: vendor.status === "active" ? "active" : "inactive", gates: { vendorSelfKpiComplete: true, procurementKpiComplete: true } })) }));
const actor = (id: string, role: PublicUser["role"], vendorId?: string): PublicUser => ({ id, name: id, email: `${id}@example.test`, role, ...(vendorId ? { vendorId } : {}) });
const vendor = actor("vendor-user", "vendor", "vendor-a");
const otherVendor = actor("other-vendor", "vendor", "vendor-b");
const site = actor("site-a", "site_manager");
const otherSite = actor("site-b", "site_manager");
const manager = site;
const otherManager = otherSite;
const admin = actor("admin", "super_admin");
const client = actor("client", "client");
const id = "vendor-work:order-a:1:line-a";
const secondId = "vendor-work:order-b:1:line-a";
let replica: Awaited<ReturnType<typeof startMongoReplicaSet>>;
let clock = new Date("2026-10-08T09:00:00Z");
const service = createVendorExecutionService({ audit: createAuditService(createMemoryRepository()), now: () => clock });
const issuedLine = { id: "line-a", procurementItemId: "item-a", procurementItemVersion: 1, estimateId: "estimate-a", estimateVersion: 2, estimateReviewRoundId: "estimate-round-a", sourceSectionId: "basket-a", sourceLineItemKey: "source-a",
  roomName: "Living", itemName: "Ceiling", brand: "Approved", uomId: "sqm", uomCode: "SQM", uomName: "Square metre", quantityMilliUnits: 12_500, unitPricePaise: 7500, gstBasisPoints: 0,
  description: "Install the approved ceiling", targetDate: "2026-10-15", netPaise: 93750, gstPaise: 0, totalPaise: 93750 };
beforeAll(async () => {
  replica = await startMongoReplicaSet("vendor-projects-tests");
  for (const model of [UserModel, VendorExecutionStateModel, VendorExecutionEventModel, VendorExecutionReviewModel, VendorWorkAssignmentModel, AuditEventModel]) await model.syncIndexes();
}, 120_000);
beforeEach(async () => {
  await replica.clear(); clock = new Date("2026-10-08T09:00:00Z");
  await UserModel.create([vendor, otherVendor, site, otherSite, admin, client].map(user => ({ _id: user.id, name: user.name, email: user.email, emailNormalized: user.email, passwordHash: "fixture-only", role: user.role, vendorId: user.vendorId ?? null, active: true })));
  await AiEstimatorKnowledgeVendorModel.collection.insertMany([{ _id: "vendor-a", name: "Vendor A", status: "active" }, { _id: "vendor-b", name: "Vendor B", status: "active" }] as any);
  await ProjectModel.collection.insertMany([{ _id: "project-a", name: "Project A", status: "active", programManagerId: manager.id }, { _id: "project-b", name: "Project B", status: "active", programManagerId: otherManager.id }] as any);
  await ProjectWorkflowTaskModel.collection.insertMany([{ _id: "site-task-a", projectId: "project-a", kind: "site_execution", assigneeRole: "site_manager", assigneeUserId: site.id, estimateId: "estimate-a", designPlanVersion: 1, status: "open", version: 1 }, { _id: "site-task-b", projectId: "project-b", kind: "site_execution", assigneeRole: "site_manager", assigneeUserId: otherSite.id, estimateId: "estimate-b", designPlanVersion: 1, status: "open", version: 1 }] as any);
  await EstimateModel.collection.insertMany(["a", "b"].map(key => ({ _id: `estimate-${key}`, projectId: `project-${key}`, status: "client_approved", designPlanStatus: "approved", designPlanVersion: 1 })) as any);
  for (const [orderId, projectId, vendorId] of [["order-a", "project-a", "vendor-a"], ["order-b", "project-a", "vendor-b"]]) {
    await ProjectPurchaseOrderModel.collection.insertOne({ _id: orderId, projectId, vendorId, orderNumber: orderId.toUpperCase(), status: "approved", approvedRevision: 1, approvedRevisionId: `revision-${orderId}`, cancelledAt: null } as any);
    await ProjectPurchaseOrderRevisionModel.collection.insertOne({ _id: `revision-${orderId}`, orderId, projectId, vendorId, orderNumber: orderId.toUpperCase(), revision: 1, lines: [{ ...issuedLine, quantityMilliUnits: orderId === "order-a" ? 12_500 : 27_000 }] } as any);
    await VendorWorkAssignmentModel.collection.insertOne({ _id: `vendor-work:${orderId}:1:line-a`, projectId, vendorId, orderId, orderRevision: 1, lineId: "line-a", procurementItemId: "item-a", estimateId: "estimate-a", estimateVersion: 2,
      estimateReviewRoundId: "estimate-round-a", sourceSectionId: "basket-a", sourceLineItemKey: "source-a", roomName: "Living", itemName: "Ceiling", description: "Approved ceiling", targetDate: "2026-10-15", status: "ready", version: 1, progress: 0, currentRound: 1, note: "", receipts: [], createdAt: clock, updatedAt: clock } as any);
  }
  await EstimateClientReviewRoundModel.collection.insertOne({ _id: "estimate-round-a", projectId: "project-a", estimateId: "estimate-a", estimateVersion: 2, status: "approved", decision: "approve", estimateSnapshot: { lineItems: [{ id: "source-a", included: true, pricingMode: "sub_vendor", mainLineId: "main-line-a", mainBasketId: "basket-a", subBasketId: "sub-a", mainBasketName: "POP", subBasketName: "Ceilings" }] } } as any);
});
afterAll(async () => { await replica?.stop(); });

describe("vendor project directory", () => {
 it("deduplicates shared projects and returns only each vendor's work", async () => {
   const unrelated = actor("unrelated-user", "vendor", "vendor-c");
   await UserModel.create({ _id: unrelated.id, name: unrelated.name, email: unrelated.email, emailNormalized: unrelated.email, passwordHash: "fixture-only", role: "vendor", vendorId: "vendor-c", active: true });
   await AiEstimatorKnowledgeVendorModel.collection.insertOne({ _id: "vendor-c", name: "Unrelated", status: "active" } as any);
   expect((await service.vendorProjects(unrelated)).total).toBe(0);
   await expect(service.vendorProject(unrelated, "project-a")).rejects.toMatchObject({ status: 404 });
   const first = await service.vendorProjects(vendor);
   expect(first.total).toBe(1);
   expect(first.items[0]).toMatchObject({ projectId: "project-a", projectName: "Project A", workCount: 1, counts: { total: 1 } });
   const own = await service.vendorProject(vendor, "project-a");
   expect(own.items.map(item => item.id)).toEqual([id]);
   expect(Object.keys(own).sort()).toEqual(["items", "limit", "offset", "project", "total"]);
   expect(JSON.stringify(own)).not.toContain("vendor-b");
   expect(JSON.stringify(own)).not.toContain("unitPricePaise");
   expect((await service.vendorProject(otherVendor, "project-a")).items.map(item => item.id)).toEqual([secondId]);
   await expect(service.vendorProject(vendor, "project-b")).rejects.toMatchObject({ status: 404 });
   await expect(service.vendorProjects(admin)).rejects.toMatchObject({ status: 404 });
   await expect(service.detail(vendor, id, "project-b")).rejects.toMatchObject({ status: 404 });
   expect((await service.detail(vendor, id, "project-a")).id).toBe(id);
   await expect(service.detail(otherVendor, id, "project-a")).rejects.toMatchObject({ status: 404 });
 });
 it("groups before pagination, searches all projects and excludes cancelled or superseded work", async () => {
   const assignment = await VendorWorkAssignmentModel.findById(id).lean();
   const order = await ProjectPurchaseOrderModel.findById("order-a").lean();
   const revision = await ProjectPurchaseOrderRevisionModel.findById("revision-order-a").lean();
   for (let index = 0; index < 24; index++) {
     const projectId = `owned-project-${String(index).padStart(2,"0")}`;
     const orderId = `owned-order-${index}`;
     await ProjectModel.collection.insertOne({ _id: projectId, name: `Owned ${String(index).padStart(2,"0")}`, status: "active" } as any);
     await ProjectPurchaseOrderModel.collection.insertOne({ ...order, _id: orderId, projectId, orderNumber: orderId, approvedRevisionId: `revision-${orderId}` } as any);
     await ProjectPurchaseOrderRevisionModel.collection.insertOne({ ...revision, _id: `revision-${orderId}`, projectId, orderId } as any);
     for (let line = 0; line < 3; line++) await VendorWorkAssignmentModel.collection.insertOne({ ...assignment, _id: `owned-work-${index}-${line}`, projectId, orderId, lineId: `line-${line}` } as any);
   }
   const page = await service.vendorProjects(vendor);
   expect(page.total).toBe(25); expect(page.items).toHaveLength(20);
   expect(new Set(page.items.map(item => item.projectId)).size).toBe(20);
   expect(page.items[0]?.workCount).toBe(3);
   const tail = await service.vendorProjects(vendor, { offset: 20 });
   expect(tail.items).toHaveLength(5);
   expect(new Set([...page.items,...tail.items].map(item=>item.projectId)).size).toBe(25);
   const search = await service.vendorProjects(vendor, { q: " OWNED 23 " });
   expect(search.total).toBe(1); expect(search.items[0]?.workCount).toBe(3);
   expect((await service.vendorProject(vendor, "owned-project-23", { limit: 1 })).project.workCount).toBe(3);
   expect((await service.vendorProject(vendor, "owned-project-23", { limit: 1 })).items).toHaveLength(1);
   expect((await service.vendorProjects(otherVendor)).total).toBe(1);
   await ProjectPurchaseOrderModel.updateOne({ _id: "owned-order-23" }, { $set: { cancelledAt: clock, status: "cancelled" } });
   expect((await service.vendorProjects(vendor, { q: "Owned 23" })).total).toBe(0);
   await expect(service.vendorProject(vendor, "owned-project-23")).rejects.toMatchObject({ status: 404 });
   await VendorWorkAssignmentModel.updateMany({ projectId: "owned-project-22" }, { $set: { status: "superseded" } });
   expect((await service.vendorProjects(vendor, { q: "Owned 22" })).total).toBe(0);
 });
 it("retains completed accessible history while active filtering uses current execution semantics", async () => {
   await VendorWorkAssignmentModel.updateOne({ _id: id }, { $set: { status: "client_approved", progress: 100 } });
   const all = await service.vendorProjects(vendor);
   expect(all.items[0]?.counts).toMatchObject({ total: 1, open: 0, clientAccepted: 1 });
   expect((await service.vendorProjects(vendor, { activity: "active" })).total).toBe(0);
   expect((await service.vendorProject(vendor, "project-a")).items[0]?.status).toBe("client_approved");
   await UserModel.updateOne({ _id: vendor.id }, { $set: { active: false } });
   await expect(service.vendorProjects(vendor)).rejects.toMatchObject({ status: 404 });
   await expect(service.vendorProject(vendor, "project-a")).rejects.toMatchObject({ status: 404 });
 });
});
