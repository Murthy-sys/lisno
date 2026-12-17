import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { startMongoReplicaSet } from "./helpers/mongo-replica-set.js";
import { createProjectCompletionService } from "../src/services/project-completion.service.js";
import { createAuditService } from "../src/services/audit.service.js";
import { createMongoRepository } from "../src/repositories/mongo.js";
import { ProjectModel } from "../src/models/Project.js";
import { EstimateModel } from "../src/models/Estimate.js";
import { EstimateClientReviewRoundModel } from "../src/models/EstimateClientReviewRound.js";
import { UserModel } from "../src/models/User.js";

let db: Awaited<ReturnType<typeof startMongoReplicaSet>>;
const service = createProjectCompletionService({ audit: createAuditService(createMongoRepository()) });
const admin = { id: "admin", role: "super_admin", name: "Admin", email: "admin@example.invalid" } as const;
const at = new Date("2026-12-01T10:00:00Z");

beforeAll(async () => {
  db = await startMongoReplicaSet("completion_queue");
  await UserModel.collection.insertMany([{ _id: "admin", role: "super_admin", active: true }, { _id: "client", role: "client", active: true }] as never[]);
  for (const projectId of ["a", "b"]) {
    await ProjectModel.collection.insertOne({ _id: projectId, status: "active", name: "Project " + projectId, clientId: "client",
      completionAuthority: "vendor_client", completionAuthorityVersion: 1, updatedAt: at } as never);
    const estimateId = "e-" + projectId;
    await EstimateModel.collection.insertOne({ _id: estimateId, projectId, version: 2, status: "client_approved", designPlanStatus: "approved",
      designPlanVersion: 1, ...(projectId === "b" ? { designPlanApprovedAt: at } : {}), designPlanApprovalSource: "client_portal",
      designPlanApprovedById: "client", clientDecisionAt: at } as never);
    await EstimateClientReviewRoundModel.collection.insertOne({ _id: "r-" + projectId, projectId, estimateId, estimateVersion: 1,
      sendGeneration: 1, dedupeKey: projectId.repeat(64), status: "approved", decision: "approve", decisionSource: "client_portal",
      decidedById: "client", decidedAt: at, estimateSnapshot: { subtotal: 100, gst: 18, total: 118,
        lineItems: [{ id: "line", catalogueId: "item", roomName: "Kitchen", specification: "Cupboard", unit: "sqft",
          rate: 100, quantity: 1, included: true, amount: 100, pricingMode: "sub_vendor" }] } } as never);
  }
}, 60000);
afterAll(async () => { await db?.stop(); });

it("isolates invalid evidence, maintains order and pagination, and reloads repaired projects", async () => {
  const page = await service.queue(admin, {});
  expect(page.total).toBe(2);
  expect(page.items.map(row => row.projectId)).toEqual(["a", "b"]);
  expect(page.items[0]).toEqual({ projectId: "a", projectName: "Project a", readyForCompletion: false,
    pendingOwner: "super_admin", recordIssue: { code: "FINANCE_EVIDENCE", message: expect.any(String) } });
  expect(page.items[1]).toMatchObject({ projectId: "b", scope: [{ sourceLineItemKey: "line" }] });
  expect(await service.queue(admin, { limit: 1, offset: 1 })).toEqual({ total: 2, limit: 1, offset: 1, items: [page.items[1]] });
  await expect(service.summary(admin, "a")).rejects.toMatchObject({ code: "FINANCE_STATE_INVALID" });
  await EstimateClientReviewRoundModel.collection.updateOne({ projectId: "b" }, { $set: { estimateVersion: 3 } });
  expect((await service.queue(admin, {})).items.map(row => "recordIssue" in row && row.recordIssue.code))
    .toEqual(["FINANCE_EVIDENCE", "APPROVAL_EVIDENCE"]);
  await EstimateModel.collection.updateOne({ projectId: "a" }, { $set: { designPlanApprovedAt: at } });
  expect((await service.queue(admin, {})).items[0]).toMatchObject({ projectId: "a", scope: [{ sourceLineItemKey: "line" }] });
});

it("propagates access failures and infrastructure errors", async () => {
  await expect(service.queue({ ...admin, id: "client", role: "client" }, {})).rejects.toMatchObject({ status: 403 });
  const read = vi.spyOn(ProjectModel, "findById").mockImplementationOnce(() => { throw new Error("driver unavailable"); });
  try { await expect(service.queue(admin, {})).rejects.toThrow("driver unavailable"); }
  finally { read.mockRestore(); }
});
