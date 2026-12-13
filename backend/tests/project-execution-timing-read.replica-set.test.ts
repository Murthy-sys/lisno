import mongoose from "mongoose";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
const approved = vi.hoisted(() => ({ lines: [{ included: true, amountPaise: 8_000_000 }] as Array<Record<string, unknown>>, available: true }));
vi.mock("../src/services/project-manager/approved-source.js", () => ({ readPMApprovedSource: async (id: string) => ({
  source: approved.available ? { estimateId: `estimate-${id}`, estimateVersion: 3, estimateReviewRoundId: `round-${id}` } : null,
  round: approved.available ? { estimateSnapshot: { lineItems: approved.lines } } : null
}) }));
import { readProjectExecutionTiming } from "../src/services/project-execution-timing-read.js";
import { createExecutionTimingSnapshot, executionCalculation } from "../src/domain/execution-timing.js";
import { defaultWorkflowTimelines } from "../src/contracts/workflow-timelines.js";
import { WorkflowTimelineConfigurationModel } from "../src/models/WorkflowTimelineConfiguration.js";
import { operationalProjectDeadline } from "../src/domain/project-deadlines.js";
import { ProjectModel } from "../src/models/Project.js";
import { startMongoReplicaSet } from "./helpers/mongo-replica-set.js";
const now = new Date("2026-12-14T08:00:00Z");
let replica: Awaited<ReturnType<typeof startMongoReplicaSet>>;
const read = (project: Record<string, any>) => mongoose.connection.transaction(session => readProjectExecutionTiming(project, "Asia/Kolkata", session, now));
beforeAll(async () => { replica = await startMongoReplicaSet("configured-execution-projection"); }, 120000);
afterAll(async () => { await replica?.stop(); });
beforeEach(async () => {
  await replica.clear(); approved.available = true; approved.lines = [{ included: true, amountPaise: 8_000_000 }];
  await WorkflowTimelineConfigurationModel.create({ _id: "organization", version: 4, bases: defaultWorkflowTimelines().bases,
    createdAt: new Date("2026-12-01"), updatedAt: new Date("2026-12-01"), updatedById: "admin" });
});

describe("approved execution duration projection", () => {
  it("discloses approved awaiting-start duration without fabricating a date or writing project state", async () => {
    const one = await read({ _id: "one", status: "planning", actualStartAt: null });
    expect(one.deadline).toMatchObject({ date: null, workdays: 40, calculation: { state: "awaiting_start", provenance: "approved_preview", estimateId: "estimate-one", configurationVersion: 4, column: 0, maximumExecutionWorkdays: 64, designWorkdays: 15, startedAt: null } });
    approved.lines = [{ included: true, amountPaise: 100_000_000 }];
    const two = await read({ _id: "two", status: "planning" });
    expect(two.deadline).toMatchObject({ date: null, workdays: 50, calculation: { estimateId: "estimate-two", band: "10_to_15_lakh", maximumExecutionWorkdays: 80 } });
    expect(two.fingerprint).not.toBe(one.fingerprint);
    expect(await ProjectModel.countDocuments()).toBe(0);
  });
  it("uses raw Custom/PMC inputs, the Designer quotient and the row-specific 30 cap", async () => {
    approved.lines = [{ included: true, amountPaise: 9_500_000 }, { included: true, amountPaise: 50_000, source: "configuration", itemType: "main_line", customizationType: "custom", pricingMode: "pmc", pmcMarginSnapshot: { vendorAmountPaise: 450_000 } }];
    expect((await read({ _id: "one", status: "planning" })).deadline).toMatchObject({ workdays: 56, calculation: { column: 20, designWorkdays: 21, maximumExecutionWorkdays: 64 } });
    approved.lines = [{ included: true, amountPaise: 9_999_000 }, { included: true, amountPaise: 1_000, source: "configuration", itemType: "main_line", customizationType: "custom" }];
    expect((await read({ _id: "one", status: "planning" })).deadline).toMatchObject({ workdays: 64, calculation: { column: 30, maximumExecutionWorkdays: 64 } });
  });
  it("retains scheduled snapshot disclosure after configuration changes and refuses malformed disclosure", async () => {
    const timing = createExecutionTimingSnapshot({ estimateId: "estimate-one", estimateVersion: 2, estimateReviewRoundId: "round-old", lineItems: approved.lines, configuration: defaultWorkflowTimelines(), timezone: "Asia/Kolkata", policyVersion: 0, startedAt: now.toISOString(), createdAt: now.toISOString(), createdById: "manager" });
    const project = { _id: "one", status: "active", actualStartAt: now, executionTiming: timing };
    const before = await read(project);
    await WorkflowTimelineConfigurationModel.updateOne({ _id: "organization" }, { $set: { version: 5, bases: defaultWorkflowTimelines().bases.map(base => ({ ...base, executionWorkdays: 100 })) } });
    expect((await read(project)).deadline).toEqual(before.deadline);
    expect(before.deadline.calculation).toMatchObject({ state: "scheduled", configurationVersion: 0, maximumExecutionWorkdays: 64 });
    expect(executionCalculation({ ...timing, duration: { status: "calculated", workdays: 500 } })).toBeNull();
  });
  it("keeps pending Custom tentative and missing sources unavailable", async () => {
    approved.lines.push({ included: true, source: "configuration", itemType: "main_line", customizationType: "custom", amountPaise: null });
    expect((await read({ _id: "one", status: "planning" })).deadline).toMatchObject({ date: null, status: "tentative", workdays: 44, calculation: { column: 5, state: "awaiting_start" } });
    approved.available = false;
    expect((await read({ _id: "one", status: "planning" })).deadline).toMatchObject({ date: null, status: "unavailable", calculation: null });
  });
});


describe("legacy duration without historical deadline", () => {
  it("shows unequal estimates without changing history, source fingerprints or operational deadlines", async () => {
    const project = { _id: "legacy", status: "active", actualStartAt: new Date("2025-01-01") };
    const before = structuredClone(project);
    const first = await read(project);
    expect(first.deadline).toMatchObject({ date: null, status: "unavailable" });
    expect(first.durationEstimate).toMatchObject({ status: "ready", workdays: 40, calculation: { estimateId: "estimate-legacy", configurationVersion: 4, maximumExecutionWorkdays: 64 } });
    expect(first.durationEstimate).not.toHaveProperty("date");
    expect(first.durationEstimate?.calculation).not.toHaveProperty("startedAt");
    approved.lines = [{ included: true, amountPaise: 100_000_000 }];
    expect((await read({ ...project, _id: "second" })).durationEstimate).toMatchObject({ workdays: 50, calculation: { estimateId: "estimate-second", maximumExecutionWorkdays: 80 } });
    approved.lines = [{ included: true, amountPaise: 9_999_000 }, { included: true, amountPaise: 1_000, source: "configuration", itemType: "main_line", customizationType: "custom" }];
    const capped = await read(project);
    expect(capped.durationEstimate).toMatchObject({ workdays: 64, calculation: { column: 30, maximumExecutionWorkdays: 64 } });
    expect(capped.fingerprint).toBe(first.fingerprint);
    expect(capped.deadline).toEqual(first.deadline);
    await WorkflowTimelineConfigurationModel.updateOne({ _id: "organization" }, { $set: { version: 5, bases: defaultWorkflowTimelines().bases.map(base => ({ ...base, executionWorkdays: 50 })) } });
    const changed = await read(project);
    expect(changed.durationEstimate).toMatchObject({ workdays: 80, calculation: { configurationVersion: 5, maximumExecutionWorkdays: 80 } });
    expect(changed.fingerprint).toBe(first.fingerprint);
    expect(project).toEqual(before);
    expect(operationalProjectDeadline(project)).toBeNull();
    expect(await ProjectModel.countDocuments()).toBe(0);
  });
  it("keeps tentative costing explicit and rejects missing configuration, approval and unsupported totals", async () => {
    const project = { _id: "legacy", status: "active", actualStartAt: now };
    approved.lines.push({ included: true, source: "configuration", itemType: "main_line", customizationType: "custom", amountPaise: null });
    expect((await read(project)).durationEstimate).toMatchObject({ status: "tentative", workdays: 44, calculation: { column: 5 } });
    approved.lines = [{ included: true, amountPaise: 999_000_000 }];
    expect((await read(project)).durationEstimate).toMatchObject({ status: "unavailable", workdays: null, reason: expect.stringContaining("supported project duration") });
    await WorkflowTimelineConfigurationModel.deleteMany({});
    expect((await read(project)).durationEstimate).toMatchObject({ status: "unavailable", workdays: null, reason: expect.stringContaining("Save the Execution") });
    approved.available = false;
    expect((await read(project)).durationEstimate).toMatchObject({ status: "unavailable", workdays: null, reason: expect.stringContaining("approved estimate") });
  });
  it("preserves valid baselines and completed records while estimating malformed active timing separately", async () => {
    const timing = createExecutionTimingSnapshot({ estimateId: "original", estimateVersion: 1, estimateReviewRoundId: "old", lineItems: approved.lines, configuration: defaultWorkflowTimelines(), timezone: "Asia/Kolkata", policyVersion: 0, startedAt: now.toISOString(), createdAt: now.toISOString(), createdById: "manager" });
    const project = { _id: "legacy", status: "active", actualStartAt: now, executionTiming: timing };
    expect((await read(project)).durationEstimate).toBeUndefined();
    const malformed = { ...project, executionTiming: { ...timing, calculatedDueAt: "invalid" } };
    expect((await read(malformed)).durationEstimate?.workdays).toBe(40);
    expect((await read({ ...malformed, status: "completed" })).durationEstimate).toBeUndefined();
    expect((await read({ _id: "completed", status: "completed", actualStartAt: now })).durationEstimate).toBeUndefined();
  });
});

describe("PM detail execution preview", () => {
  const detail = (project: Record<string, unknown>, zone = "Asia/Kolkata") =>
    mongoose.connection.transaction(session => readProjectExecutionTiming(project, zone, session, now, true));
  const project = { _id: "legacy", actualStartAt: new Date("2026-10-02T19:00:00Z"), status: "active" };

  it("uses defined defaults only on the detail read and advances a local Saturday across weekends", async () => {
    await WorkflowTimelineConfigurationModel.deleteMany({});
    approved.lines = [{ included: true, amountPaise: 86_000_000 }];
    const prior = await read(project);
    const display = await detail(project);
    expect(display.preview).toMatchObject({ startDate: "2026-10-03", finishDate: "2026-11-28",
      estimate: { workdays: 40, calculation: { configurationVersion: 0, maximumExecutionWorkdays: 64 } } });
    expect(display.deadline).toEqual(prior.deadline);
    expect(display.fingerprint).toBe(prior.fingerprint);
    expect(prior.preview).toBeUndefined();
    expect(prior.durationEstimate?.status).toBe("unavailable");
    expect(await WorkflowTimelineConfigurationModel.countDocuments()).toBe(0);
    approved.lines = [{ included: true, amountPaise: 120_000_000 }];
    expect((await detail({ ...project, _id: "second" })).preview?.estimate).toMatchObject({ workdays: 50,
      calculation: { estimateId: "estimate-second", maximumExecutionWorkdays: 80 } });
  });

  it("uses saved overrides, keeps tentative costing, and requires a verified start and calendar for dates", async () => {
    await WorkflowTimelineConfigurationModel.updateOne({}, { $set: { bases: defaultWorkflowTimelines().bases.map(base => ({ ...base, executionWorkdays: 10 })) } });
    approved.lines.push({ included: true, source: "configuration", itemType: "main_line", customizationType: "custom", amountPaise: null });
    const display = await detail(project);
    expect(display.preview).toMatchObject({ finishDate: "2026-10-20", estimate: { status: "tentative", workdays: 11, calculation: { configurationVersion: 4 } } });
    expect((await detail(project, "Invalid/Zone")).preview).toMatchObject({ finishDate: null, estimate: { workdays: 11 }, reason: expect.stringContaining("timezone") });
    expect((await detail({ ...project, actualStartAt: null })).deadline).toMatchObject({ date: null, workdays: 11, calculation: { state: "awaiting_start" } });
    expect((await detail({ ...project, actualStartAt: new Date("2030-01-01") })).preview).toMatchObject({ startDate: null, finishDate: null, estimate: { workdays: 11 } });
  });

  it("never replaces malformed saved settings with default days", async () => {
    const prior = await read(project);
    await WorkflowTimelineConfigurationModel.collection.updateOne({}, { $set: { bases: [] } });
    const malformed = await detail(project);
    expect(malformed.fingerprint).toBe(prior.fingerprint);
    expect(malformed.recoverable).toBe(prior.recoverable);
    expect((await detail({ _id: "before-start", status: "planning" })).preview?.estimate).toMatchObject({ status: "unavailable", workdays: null });
    expect((await detail(project)).preview).toMatchObject({ finishDate: null, estimate: { status: "unavailable", workdays: null, reason: expect.stringContaining("invalid") } });
  });
});
