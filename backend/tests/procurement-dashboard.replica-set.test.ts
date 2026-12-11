import express from "express";
import jwt from "jsonwebtoken";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { ChatActor } from "../src/contracts/project-chat.js";
import type { ProjectStatusSummary } from "../src/contracts/project-status.js";
import { errorHandler } from "../src/middleware/errors.js";
import { AuditEventModel } from "../src/models/AuditEvent.js";
import { ClientSignoffPaymentReceiptModel } from "../src/models/ClientSignoffPaymentReceipt.js";
import { ProcurementInspectionVisitModel } from "../src/models/ProcurementInspectionVisit.js";
import { ProjectPurchaseOrderModel } from "../src/models/ProjectPurchaseOrder.js";
import { createMemoryRepository } from "../src/repositories/memory.js";
import { createProcurementDashboardRouter } from "../src/routes/procurement-dashboard.js";
import type { AuthService, PublicUser } from "../src/services/auth.service.js";
import { createProcurementDashboardService } from "../src/services/procurement-dashboard.service.js";
import { chatFixtureData, chatProject, chatUser } from "./helpers/project-chat.js";
import { startMongoReplicaSet } from "./helpers/mongo-replica-set.js";

const now = new Date("2026-12-04T02:00:00.000Z");
const buyer = chatUser("buyer-one", "procurement");
const otherBuyer = chatUser("buyer-two", "procurement");
const sessionActor = (user: PublicUser): ChatActor => ({
  id: user.id, role: user.role, sessionVersion: 1, expiresAt: now.valueOf() / 1_000 + 3_600
});

function fixture() {
  const { seed } = chatFixtureData();
  const ids = ["estimate", "approval", "design", "pay", "verified", "issue", "unavailable", "design-conflict", "finished", "outside"];
  seed.users.push(buyer, otherBuyer);
  seed.projects = ids.map(id => ({
    ...chatProject(id, `client-${id}`),
    status: id === "finished" ? "completed" : "active"
  }));
  seed.projectAccessGrants = ids.map(id => ({
    id: `grant-${id}`, projectId: id, userId: id === "outside" ? otherBuyer.id : buyer.id,
    module: "procurement", source: "access_request", accessRequestId: null, grantedById: "super",
    active: true, grantedAt: now.toISOString(), revokedAt: null, revokedById: null, revocationReason: null,
    version: 1, createdAt: now.toISOString(), updatedAt: now.toISOString()
  }));
  const keys: Record<string, string> = { estimate: "estimate_preparation", approval: "estimate_approval", design: "client_kickoff",
    pay: "purchase_order", verified: "purchase_order", issue: "purchase_order", unavailable: "estimate_approval",
    "design-conflict": "space_planning_tentative_look_feel", outside: "estimate_preparation" };
  const summary = (projectId: string): ProjectStatusSummary => {
    const signoff = ["pay", "verified", "design-conflict", "estimate"].includes(projectId);
    return {
      projectId, projectName: `Project ${projectId}`, projectStatus: "active", serverNow: now.toISOString(),
      state: projectId === "unavailable" ? "unavailable" : "active",
      currentStage: { key: keys[projectId]!, label: keys[projectId]! }, pendingActions: [], issue: null,
      ...(signoff ? { designSignoff: {
        projectId, estimateId: `estimate-${projectId}`,
        state: ["design-conflict", "estimate"].includes(projectId) ? "source_issue" as const : "awaiting_designer_signoff" as const,
        responsibleDesigner: null,
        source: { reviewRoundId: "round", designPlanVersion: 1, designScopeRevision: 1, designLifecycleVersion: 1, sourceDigest: `digest-${projectId}`, assignmentDigest: "assignment" },
        clientSignoff: { id: "signoff", reviewRoundId: "round", designPlanVersion: 1, designScopeRevision: 1, sourceDigest: `digest-${projectId}`, signerId: `client-${projectId}`, signedAt: now.toISOString() },
        clientApproval: null, signoff: null, canSignOff: false, procurementAllowed: false, blockers: []
      } } : {})
    };
  };
  const prepared = (projectId: string) => ({ projectId, projectName: `Project ${projectId}`, projectNumber: "PROJECT0001", taskId: `task-${projectId}`, taskVersion: 1,
    taskStatus: "open", taskProgress: 0, openedAt: now.toISOString(), updatedAt: now.toISOString(), clientName: "Fixture client",
    estimateId: `estimate-${projectId}`, estimateVersion: 1, sections: [] });
  const procurement = { listProjects: vi.fn(async () => [prepared("issue"), prepared("prepared-only")]) };
  const projectStatus = { get: vi.fn(async (_actor: ChatActor, projectId: string) => summary(projectId)) };
  const service = createProcurementDashboardService({ repository: createMemoryRepository(seed), procurement, projectStatus, now: () => now,
    settledEarlierPayment: async () => false });
  return { service, projectStatus, procurement };
}

let replica: Awaited<ReturnType<typeof startMongoReplicaSet>>;
beforeAll(async () => { replica = await startMongoReplicaSet("procurement-dashboard-regression"); }, 120_000);
beforeEach(async () => { await replica.clear(); });
afterAll(async () => { await replica?.stop(); });

const auditEvent = (id: string, action: string, projectId: string, at: string, result: Record<string, unknown> = {}) => ({
  _id: id, action, occurredAt: new Date(at), newValues: { projectId, ...result }
});

describe("Procurement dashboard projection", () => {
  it("rolls up distinct projects across exact local boundaries and keeps unrelated activity outside the projection", async () => {
    const { service, projectStatus } = fixture();
    await AuditEventModel.collection.insertMany([
      auditEvent("old", "procurement_basket_award_submitted", "finished", "2026-11-06T18:29:59.999Z"),
      auditEvent("first", "procurement_basket_award_submitted", "issue", "2026-11-06T18:30:00.000Z"),
      auditEvent("same-week", "procurement_basket_work_order_issued", "issue", "2026-11-09T00:00:00.000Z"),
      auditEvent("second", "project_purchase_order_issued", "issue", "2026-11-13T18:30:00.000Z"),
      auditEvent("legacy", "project_purchase_order_decided", "finished", "2026-11-20T18:30:00.000Z", { decision: "approve", approvedTotalPaise: 1 }),
      auditEvent("not-issued", "project_purchase_order_decided", "approval", "2026-11-25T00:00:00.000Z", { decision: "approve", approvedTotalPaise: null }),
      auditEvent("unrelated", "unrelated_action", "approval", "2026-11-26T00:00:00.000Z"),
      auditEvent("outside", "procurement_basket_award_submitted", "outside", "2026-11-28T00:00:00.000Z"),
      auditEvent("future", "procurement_basket_award_submitted", "estimate", "2026-12-04T02:00:00.001Z")
    ]);
    await ProjectPurchaseOrderModel.collection.insertOne({ _id: "order", projectId: "issue", approvedRevisionId: "revision",
      approvedAt: new Date("2026-11-13T18:30:00.000Z") });
    await ProcurementInspectionVisitModel.collection.insertMany([
      { _id: "visit", projectId: "prepared-only", isOriginal: true, recordedAt: now },
      { _id: "correction", projectId: "design", isOriginal: false, recordedAt: now }
    ]);
    const dashboard = await service.get(buyer, sessionActor(buyer));
    expect(dashboard.timezone).toBe("Asia/Kolkata");
    expect(dashboard.weeks).toEqual([
      { startsOn: "2026-11-07", endsOn: "2026-11-13", projectIds: ["issue"] },
      { startsOn: "2026-11-14", endsOn: "2026-11-20", projectIds: ["issue"] },
      { startsOn: "2026-11-21", endsOn: "2026-11-27", projectIds: ["finished"] },
      { startsOn: "2026-11-28", endsOn: "2026-12-04", projectIds: ["prepared-only"] }
    ]);
    expect(dashboard.projects[0]?.id).toBe("prepared-only");
    expect(dashboard.projects.at(-1)?.id).toBe("finished");
    expect(dashboard.projects.filter(project => project.id === "issue")).toHaveLength(1);
    expect(dashboard.projects).not.toContainEqual(expect.objectContaining({ id: "outside" }));
    expect(projectStatus.get).not.toHaveBeenCalledWith(expect.anything(), "outside");
    expect(dashboard.projects.find(project => project.id === "approval")?.latestActivityAt).toBeNull();
    const otherDashboard = await service.get(otherBuyer, sessionActor(otherBuyer));
    expect(otherDashboard.weeks[3]?.projectIds).toContain("outside");
    expect(otherDashboard.projects).not.toContainEqual(expect.objectContaining({ id: "design" }));
  });

  it("uses current scope for pipeline stages and distinguishes verified Client payment from an unrelated or pending receipt", async () => {
    const { service } = fixture();
    await ProjectPurchaseOrderModel.collection.insertOne({ _id: "prior-order", projectId: "approval",
      approvedRevisionId: "prior-revision", approvedAt: new Date("2026-10-30T12:00:00.000Z") });
    await ClientSignoffPaymentReceiptModel.collection.insertMany([
      { _id: "pending", projectId: "pay", signerId: "client-pay", sourceDigest: "digest-pay", status: "pending" },
      { _id: "wrong-signer", projectId: "pay", signerId: "client-verified", sourceDigest: "digest-pay", status: "verified" },
      { _id: "wrong-source", projectId: "pay", signerId: "client-pay", sourceDigest: "previous-scope", status: "verified" },
      { _id: "verified", projectId: "verified", signerId: "client-verified", sourceDigest: "digest-verified", status: "verified" }
    ]);
    const dashboard = await service.get(buyer, sessionActor(buyer));
    expect(dashboard.pipeline).toEqual([
      { stage: "estimation", projectIds: ["estimate"] }, { stage: "estimation_approval", projectIds: ["approval"] },
      { stage: "design_approval", projectIds: ["design"] }, { stage: "initial_payment", projectIds: ["pay"] }
    ]);
    expect(dashboard.needsReviewProjectIds).toEqual(["design-conflict", "unavailable"]);
    expect(JSON.stringify(dashboard)).not.toContain("wrong-signer");
    const otherDashboard = await service.get(otherBuyer, sessionActor(otherBuyer));
    expect(otherDashboard.pipeline[0]?.projectIds).toEqual(["outside"]);
    expect(otherDashboard.pipeline[3]?.projectIds).toEqual([]);
  });

  it("partitions the scoped population with stable keys and reconciles unequal summary counts", async () => {
    const { service, projectStatus, procurement } = fixture();
    await ClientSignoffPaymentReceiptModel.collection.insertOne({
      _id: "verified-for-summary", projectId: "verified", signerId: "client-verified", sourceDigest: "digest-verified", status: "verified"
    });
    const prepared = await procurement.listProjects();
    procurement.listProjects.mockResolvedValue([
      ...prepared,
      { ...prepared[0]!, projectId: "task-complete", taskStatus: "completed" },
      { ...prepared[0]!, projectId: "task-active", taskStatus: "in_progress" }
    ]);
    const originalSummary = projectStatus.get.getMockImplementation()!;
    projectStatus.get.mockImplementation(async (actor, id) => {
      const summary = await originalSummary(actor, id);
      // Display wording must never decide the stable category.
      return id === "issue" ? { ...summary, currentStage: { key: "execution", label: "Purchase order" } } : summary;
    });
    const result = await service.get(buyer, sessionActor(buyer));
    expect(result.summary).toEqual({ totalProjects: 12, procurementReady: 1, purchaseOrders: 1, preProcurement: 4, completed: 1 });
    const distributed = result.stageDistribution.flatMap(bucket => bucket.projectIds);
    expect(distributed).toHaveLength(result.projects.length);
    expect(new Set(distributed).size).toBe(result.projects.length);
    expect([...distributed].sort()).toEqual(result.projects.map(project => project.id).sort());
    for (const bucket of result.stageDistribution) {
      expect(bucket.projectIds.every(id => result.projects.find(project => project.id === id)?.stageKey === bucket.stageKey)).toBe(true);
    }
    expect(result.projects.find(project => project.id === "issue")).toMatchObject({ status: "Purchase order", stageKey: "other" });
    expect(result.projects.find(project => project.id === "task-complete")).toMatchObject({ status: "Procurement complete", stageKey: "procurement_complete" });
    expect(result.projects.find(project => project.id === "task-active")?.stageKey).toBe("procurement_in_progress");
    expect(result.projects.find(project => project.id === "finished")?.stageKey).toBe("completed");
    expect(result.stageDistribution.find(bucket => bucket.stageKey === "needs_review")?.projectIds.sort()).toEqual(["design-conflict", "unavailable"]);
    expect(new Set(result.pipeline.flatMap(bucket => bucket.projectIds)).size).toBe(result.summary.preProcurement);
    expect(distributed).not.toContain("outside");
  });

  it("reports genuine empty summary and distribution for a buyer without projects", async () => {
    const { seed } = chatFixtureData();
    seed.users.push(buyer);
    seed.projects = [];
    seed.projectAccessGrants = [];
    const service = createProcurementDashboardService({
      repository: createMemoryRepository(seed), procurement: { listProjects: async () => [] },
      projectStatus: { get: vi.fn() }, now: () => now
    });
    const result = await service.get(buyer, sessionActor(buyer));
    expect(result.projects).toEqual([]);
    expect(result.stageDistribution).toEqual([]);
    expect(result.summary).toEqual({ totalProjects: 0, procurementReady: 0, purchaseOrders: 0, preProcurement: 0, completed: 0 });
    expect(result.weeks.every(week => week.projectIds.length === 0)).toBe(true);
    expect(result.pipeline.every(bucket => bucket.projectIds.length === 0)).toBe(true);
  });

  it("protects the HTTP operation and prevents shared caching", async () => {
    const { service } = fixture();
    const admin = chatUser("super", "super_admin");
    const auth = { authenticate: vi.fn(async (token: string) => jwt.decode(token) && (jwt.decode(token) as { id: string }).id === buyer.id ? buyer : admin) } as unknown as AuthService;
    const app = express();
    app.use("/api/v1", createProcurementDashboardRouter(auth, service));
    app.use(errorHandler);
    const token = (user: PublicUser) => jwt.sign({ id: user.id, role: user.role, sessionVersion: 1, exp: sessionActor(user).expiresAt }, "synthetic-test-signing-key", { noTimestamp: true });
    const path = "/api/v1/procurement/dashboard";
    await request(app).get(path).expect(401);
    await request(app).get(path).set("Authorization", `Bearer ${token(admin)}`).expect(403);
    const result = await request(app).get(path).set("Authorization", `Bearer ${token(buyer)}`).expect(200);
    expect(result.headers["cache-control"]).toBe("private, no-store");
    expect(result.body.data.projects.some((row: { id: string }) => row.id === "outside")).toBe(false);
  });
});
