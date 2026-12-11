import mongoose from "mongoose";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { buildActivationExecutionTiming, recoverExecutionTiming, fenceExecutionTiming } from "../src/services/execution-timing.service.js";
import { defaultWorkflowTimelines } from "../src/contracts/workflow-timelines.js";
import { ProjectModel } from "../src/models/Project.js";
import { WorkflowTimelineConfigurationModel } from "../src/models/WorkflowTimelineConfiguration.js";
import { AuditEventModel } from "../src/models/AuditEvent.js";
import { EstimateClientReviewRoundModel } from "../src/models/EstimateClientReviewRound.js";
import { ProjectWorkflowTaskModel } from "../src/models/ProjectWorkflowTask.js";
import { QuotationDesignHandoffModel } from "../src/models/QuotationDesignHandoff.js";
import { createMongoRepository } from "../src/repositories/mongo.js";
import { startMongoReplicaSet } from "./helpers/mongo-replica-set.js";

let replica: Awaited<ReturnType<typeof startMongoReplicaSet>>;
const start = new Date("2026-10-08T09:00:00Z");
const later = new Date("2026-10-10T09:00:00Z");
const lineItems = [{ included: true, amountPaise: 1_000_000 }];
const bases = defaultWorkflowTimelines().bases;
const newBases = bases.map(base => ({ ...base, executionWorkdays: base.executionWorkdays + 10 }));
const transaction = <T>(run: (session: mongoose.ClientSession) => Promise<T>) => mongoose.connection.transaction(run);
beforeAll(async () => { replica = await startMongoReplicaSet("execution-timing-tests"); }, 120000);
afterAll(async () => { await replica?.stop(); });
beforeEach(async () => {
  await replica.clear();
  await ProjectModel.collection.insertOne({ _id: "project-a", name: "Project A", status: "active", actualStartAt: start, plannedStartAt: start, plannedEndAt: new Date("2027-01-01"), createdAt: start, updatedAt: start } as any);
  await WorkflowTimelineConfigurationModel.create({ _id: "organization", version: 1, bases, createdAt: new Date("2026-10-01"), updatedAt: new Date("2026-10-01"), updatedById: "admin" });
}, 30000);
async function seedSource() {
  await EstimateClientReviewRoundModel.collection.insertOne({ _id: "round-a", estimateId: "estimate-a", estimateVersion: 2, projectId: "project-a",
    status: "approved", decision: "approve", decidedAt: new Date("2026-10-07"), decidedById: "client-a", estimateSnapshot: { lineItems } } as any);
  await ProjectWorkflowTaskModel.collection.insertOne({ _id: "task-a", projectId: "project-a", estimateId: "estimate-a", kind: "site_execution", designPlanVersion: 4, preparationOnly: false, openedAt: start } as any);
  await QuotationDesignHandoffModel.collection.insertOne({ _id: "handoff-a", projectId: "project-a", estimateId: "estimate-a", estimateVersion: 2,
    estimateReviewRoundId: "round-a", designPlanVersion: 4, occurredAt: new Date("2026-10-07T12:00:00Z") } as any);
}

describe("frozen execution timing and explicit recovery", () => {
  it("persists an activation snapshot atomically and keeps it after configuration edits", async () => {
    await transaction(async session => {
      const timing = await buildActivationExecutionTiming({ projectId: "project-a", estimateId: "estimate-a", estimateVersion: 2,
        estimateReviewRoundId: "round-a", lineItems, startedAt: start, at: start, actorId: "admin" }, session);
      await ProjectModel.updateOne({ _id: "project-a" }, { $set: { executionTiming: timing } }, { session });
    });
    const original = (await ProjectModel.findById("project-a").lean())!.executionTiming;
    expect(original.duration).toEqual({ status: "calculated", workdays: 40 });
    await WorkflowTimelineConfigurationModel.updateOne({ _id: "organization" }, { $set: { version: 2, bases: newBases, updatedAt: later } });
    await transaction(session => recoverExecutionTiming("project-a", "admin", later, session));
    expect((await ProjectModel.findById("project-a").lean())!.executionTiming).toEqual(original);
    expect((await createMongoRepository().findProjectById("project-a"))!.executionTiming).toEqual(original);
  });
  it("serializes concurrent configuration updates with activation snapshot creation", async () => {
    await Promise.all([
      transaction(async session => {
        const timing = await buildActivationExecutionTiming({ projectId: "project-a", estimateId: "estimate-a", estimateVersion: 2,
          estimateReviewRoundId: "round-a", lineItems, startedAt: start, at: start, actorId: "admin" }, session);
        await ProjectModel.updateOne({ _id: "project-a" }, { $set: { executionTiming: timing } }, { session });
      }),
      transaction(async session => {
        await fenceExecutionTiming(session, start);
        await WorkflowTimelineConfigurationModel.updateOne({ _id: "organization", version: 1 }, { $set: { version: 2, bases: newBases, updatedAt: start } }, { session });
      })
    ]);
    const saved = (await ProjectModel.findById("project-a").lean())!.executionTiming;
    expect([1, 2]).toContain(saved.configurationVersion);
    expect(saved.duration.workdays).toBe(saved.configurationVersion === 1 ? 40 : 50);
    expect(saved.configurationBases[0].executionWorkdays).toBe(saved.duration.workdays);
  });
  it("rolls back timing with activation transaction failure", async () => {
    await expect(transaction(async session => {
      const timing = await buildActivationExecutionTiming({ projectId: "project-a", estimateId: "estimate-a", estimateVersion: 2,
        estimateReviewRoundId: "round-a", lineItems, startedAt: start, at: start, actorId: "admin" }, session);
      await ProjectModel.updateOne({ _id: "project-a" }, { $set: { executionTiming: timing } }, { session });
      throw new Error("rollback");
    })).rejects.toThrow("rollback");
    expect((await ProjectModel.findById("project-a").lean())!.executionTiming).toBeUndefined();
  });
  it("recovers only an immutable handoff bound to the original activation task", async () => {
    await seedSource();
    await transaction(session => recoverExecutionTiming("project-a", "site-a", later, session));
    expect((await ProjectModel.findById("project-a").lean())!.executionTiming).toMatchObject({ provenance: "historical_recovery", startedAt: start.toISOString(),
      estimateReviewRoundId: "round-a", configurationVersion: 1, duration: { workdays: 40 }, evidenceIds: ["workflow-timelines:1", "task-a", "handoff-a", "round-a"] });
  });
  it("does not infer activation identity from the latest approved round alone", async () => {
    await seedSource();
    await QuotationDesignHandoffModel.deleteMany({});
    await expect(transaction(session => recoverExecutionTiming("project-a", "site-a", later, session))).rejects.toMatchObject({ code: "EXECUTION_TIMING_REVIEW_REQUIRED" });
    expect((await ProjectModel.findById("project-a").lean())!.executionTiming).toBeUndefined();
  });
  it("requires the complete validated configuration chain when current values are newer", async () => {
    await seedSource();
    await WorkflowTimelineConfigurationModel.updateOne({ _id: "organization" }, { $set: { version: 2, bases: newBases, updatedAt: later } });
    await AuditEventModel.collection.insertMany([
      { _id: "config-1", entityId: "organization", entityType: "workflow_timelines", action: "workflow_timelines_updated", occurredAt: new Date("2026-10-01"), oldValues: { version: 0, bases }, newValues: { version: 1, bases } },
      { _id: "config-2", entityId: "organization", entityType: "workflow_timelines", action: "workflow_timelines_updated", occurredAt: later, oldValues: { version: 1, bases }, newValues: { version: 2, bases: newBases } }
    ] as any);
    await transaction(session => recoverExecutionTiming("project-a", "site-a", later, session));
    expect((await ProjectModel.findById("project-a").lean())!.executionTiming).toMatchObject({ configurationVersion: 1, duration: { workdays: 40 } });
    await ProjectModel.updateOne({ _id: "project-a" }, { $unset: { executionTiming: "" } });
    await AuditEventModel.deleteOne({ _id: "config-1" });
    await expect(transaction(session => recoverExecutionTiming("project-a", "site-a", later, session))).rejects.toMatchObject({ code: "EXECUTION_TIMING_REVIEW_REQUIRED" });
    expect((await ProjectModel.findById("project-a").lean())!.executionTiming).toBeUndefined();
  });
  it("cannot use current source with an earlier historical start", async () => {
    await seedSource();
    await expect(transaction(session => buildActivationExecutionTiming({ projectId: "project-a", estimateId: "estimate-a", estimateVersion: 3,
      estimateReviewRoundId: "round-new", lineItems: [{ amountPaise: 2000000 }], startedAt: start, at: later, actorId: "admin" }, session)))
      .rejects.toMatchObject({ code: "EXECUTION_TIMING_REVIEW_REQUIRED" });
  });
});
