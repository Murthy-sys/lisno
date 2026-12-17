import { afterAll, beforeAll, expect, it } from "vitest";
import { UserModel } from "../src/models/User.js";
import { LeadModel } from "../src/models/Lead.js";
import { SalesFeedbackModel } from "../src/models/SalesFeedback.js";
import { LeadActivityModel } from "../src/models/LeadActivity.js";
import { LeadStageTransitionModel } from "../src/models/LeadStageTransition.js";
import { EstimateClientReviewRoundModel } from "../src/models/EstimateClientReviewRound.js";
import { AuditEventModel } from "../src/models/AuditEvent.js";
import { createMongoRepository } from "../src/repositories/mongo.js";
import { salesPerformance } from "../src/services/sales-performance.service.js";
import { startMongoReplicaSet } from "./helpers/mongo-replica-set.js";

const sales = { id: "a", name: "A", role: "estimator_sales", email: "a@example.invalid" } as const;
const admin = { id: "admin", name: "Admin", role: "super_admin", email: "admin@example.invalid" } as const;
const now = new Date("2026-12-17T10:00:00Z");
const at = new Date("2026-12-08T04:30:00Z");
let replica: Awaited<ReturnType<typeof startMongoReplicaSet>>;
beforeAll(async () => {
  replica = await startMongoReplicaSet();
  await UserModel.collection.insertMany(
    [sales, { ...sales, id: "b", name: "B", email: "b@example.invalid" }, admin].map((user) => ({
      ...user,
      _id: user.id,
      active: true,
      createdAt: at,
      updatedAt: at,
    })) as never[],
  );
  for (const ownerId of ["a", "b"]) {
    const leadId = "lead-" + ownerId;
    await LeadModel.collection.insertOne({
      _id: leadId,
      ownerId,
      projectId: "project-" + ownerId,
      stage: "contacted",
      createdAt: at,
      health: { band: "amber" },
    } as never);
    await LeadStageTransitionModel.collection.insertOne({
      _id: "initial-" + ownerId,
      leadId,
      toStage: "new_lead",
      source: "initiation",
      actorId: "admin",
      occurredAt: at,
    } as never);
    await AuditEventModel.collection.insertOne({
      _id: "created-" + ownerId,
      action: "lead_created",
      entityType: "lead",
      entityId: leadId,
      occurredAt: at,
      actorId: "admin",
      newValues: { ownerId },
    } as never);
  }
  await LeadActivityModel.collection.insertOne({
    _id: "call-a",
    leadId: "lead-a",
    actorId: "a",
    occurredAt: at,
    type: "call",
    outcome: "reached",
  } as never);
  await EstimateClientReviewRoundModel.collection.insertOne({
    _id: "round-a",
    leadId: "lead-a",
    estimateId: "e",
    estimateVersion: 1,
    createdAt: at,
    portalAvailableAt: at,
    estimateSnapshot: { total: 14.35 },
  } as never);
  await SalesFeedbackModel.collection.insertOne({
    _id: "project-b",
    ownerId: "b",
    submittedAt: at,
    clarity: 4,
    knowledge: 5,
  } as never);
}, 120000);
afterAll(async () => replica?.stop(), 60000);

it("keeps self results isolated, scoped aggregate metrics and team denominators consistent", async () => {
  const repo = createMongoRepository();
  const own = await salesPerformance(repo, sales, {}, now);
  expect(own.employees).toEqual([{ id: "a", name: "A" }]);
  expect(own.totals).toMatchObject({
    assigned: 1,
    feedback: { count: 0 },
    estimates: 1,
    estimateValuePaise: 1435,
    health: { amber: 1 },
    process: { firstCall: { passed: 1, total: 1 } },
  });
  await expect(salesPerformance(repo, sales, { employeeId: "b" }, now)).rejects.toMatchObject({ status: 403 });
  const team = await salesPerformance(repo, admin, {}, now);
  expect(team.totals).toMatchObject({
    assigned: 2,
    health: { amber: 2 },
    feedback: { count: 1, average: 4.5 },
    process: { firstCall: { passed: 1, total: 2 } },
  });
  const selected = await salesPerformance(repo, admin, { employeeId: "b" }, now);
  expect(selected.totals).toMatchObject({
    assigned: 1,
    estimates: 0,
    feedback: { count: 1 },
    process: { firstCall: { passed: 0, total: 1 } },
  });
});

it("preserves historical attribution in filtered admin reports after reassignment while live health moves", async () => {
  const repo = createMongoRepository();
  await LeadModel.updateOne({ _id: "lead-a" }, { $set: { ownerId: "b" } });
  try {
    const team = await salesPerformance(repo, admin, {}, now);
    for (const employeeId of ["a", "b"]) {
      const filtered = await salesPerformance(repo, admin, { employeeId }, now);
      const row = team.rows.find((entry) => entry.employeeId === employeeId)!;
      expect(filtered.rows).toEqual([row]);
      expect({ ...filtered.totals, employeeId, name: row.name }).toEqual(row);
      expect(filtered.totals).toMatchObject({
        assigned: 1,
        estimates: employeeId === "a" ? 1 : 0,
        health: { amber: employeeId === "a" ? 0 : 2 },
      });
    }
    const own = await salesPerformance(repo, sales, {}, now);
    expect(own.totals).toMatchObject({ assigned: 0, estimates: 0, health: { amber: 0 } });
  } finally {
    await LeadModel.updateOne({ _id: "lead-a" }, { $set: { ownerId: "a" } });
  }
});
import { ProjectModel } from "../src/models/Project.js";
import { ClientDesignSignoffModel } from "../src/models/ClientDesignSignoff.js";
import { ClientSignoffPaymentReceiptModel } from "../src/models/ClientSignoffPaymentReceipt.js";
import { SignoffAgreementAcceptanceModel } from "../src/models/SignoffAgreement.js";
it("deduplicates wins, rejects stale approvals and never treats unclassified receipts as booking advances", async () => {
  const repo = createMongoRepository();
  const projectId = "project-a";
  await ProjectModel.collection.insertOne({
    _id: projectId,
    clientId: "c",
    assignedEstimatorId: "a",
    name: "Kitchen",
  } as never);
  for (const i of [1, 2])
    await LeadStageTransitionModel.collection.insertOne({
      _id: "win" + i,
      leadId: "lead-a",
      toStage: "won",
      occurredAt: new Date(+at + i * 1000),
      salesOwnerId: "a",
    } as never);
  await SignoffAgreementAcceptanceModel.collection.insertOne({
    _id: "signed",
    projectId,
    signerId: "c",
    acceptedAt: at,
  } as never);
  const report = async () => (await salesPerformance(repo, sales, {}, now)).ledger;
  expect(await report()).toMatchObject([
    { agreement: { id: "signed" }, bookingAdvance: "unavailable", feedback: null, ownership: "consistent" },
  ]);
  await ClientDesignSignoffModel.collection.insertOne({
    _id: "old",
    projectId,
    signerId: "c",
    sourceDigest: "stale",
  } as never);
  for (const status of ["pending", "verified"])
    await ClientSignoffPaymentReceiptModel.collection.insertOne({
      _id: status,
      projectId,
      status,
      allocation: { sourceLineItemKey: status },
    } as never);
  expect(await report()).toMatchObject([{ bookingAdvance: "unavailable", design: null }]);
  expect(await ClientSignoffPaymentReceiptModel.countDocuments()).toBe(2);
  await ProjectModel.updateOne({ _id: projectId }, { assignedEstimatorId: "b" });
  expect(await report()).toEqual([]);
  expect((await salesPerformance(repo, admin, { employeeId: "a" }, now)).ledger).toMatchObject([
    { ownership: "reassigned" },
  ]);
});
