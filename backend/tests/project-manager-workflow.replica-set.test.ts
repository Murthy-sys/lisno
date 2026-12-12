import { EstimateModel } from "../src/models/Estimate.js";
import { WorkflowTimelineConfigurationModel } from "../src/models/WorkflowTimelineConfiguration.js";
import { EstimateClientReviewRoundModel } from "../src/models/EstimateClientReviewRound.js";
import { ProjectWorkflowTaskModel } from "../src/models/ProjectWorkflowTask.js";
import { QuotationDesignHandoffModel } from "../src/models/QuotationDesignHandoff.js";
import { defaultWorkflowTimelines } from "../src/contracts/workflow-timelines.js";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { PMWorkflowView } from "../src/contracts/project-manager-workflow.js";
import type { PublicUser } from "../src/services/auth.service.js";

// Source adapters have their own integration suites. These fixtures isolate the
// coordinator's real Mongo transactions, fences, evidence and history decisions.
const sourceState = vi.hoisted(() => ({ approvedDuration: false, token: "a".repeat(64), blockers: [] as string[], executionBlockers: [] as Array<{ code: string; message: string }>, assignments: [] as Array<{ _id: string; projectId: string; orderRevision: number; version: number; status: string }> }));
vi.mock("../src/services/project-manager/handover.js", () => ({ readPMWorkflowHandover: async (_actor: unknown, projectId: string, _session: unknown, acknowledgement: unknown) => ({
  available: true, submittedVersion: 1, sourceToken: sourceState.token, submittedBy: "Designer", submittedAt: "2026-12-11T08:00:00Z",
  procurementAcknowledgedBy: null, procurementAcknowledgedAt: null, checks: [{ id: "drawing", label: "Drawings", value: "Complete" }],
  documents: [{ id: "drawing", label: "Approved drawing", kind: "drawing", href: `/projects/${projectId}/drawing` }], scope: [], blockers: sourceState.blockers, acknowledgement
}) }));
vi.mock("../src/services/project-manager/sources.js", () => ({ readPMSources: async (_actor: unknown, project: { _id: string }) => ({
  source: { estimateId: `estimate-${project._id}`, estimateVersion: 1, estimateReviewRoundId: "approved-round", allLineItems: [{ key: "approved-line", included: true, roomName: "Living", specification: "Cabinet", quantity: 1, unit: "nos", amountPaise: 10000 }] },
  assignments: sourceState.assignments, work: [], lines: [{ id: "approved-line", exception: "externally_fulfilled", scope: "execution", allocations: [], quantity: 1 }],
  progress: { actual: 100, issues: [] }
}) }));
vi.mock("../src/services/project-manager/approved-source.js", () => ({ readPMApprovedSource: async () => sourceState.approvedDuration ? ({ source: { estimateId: "estimate-a", estimateVersion: 1, estimateReviewRoundId: "approved-round" }, round: { estimateSnapshot: { lineItems: [{ included: true, amountPaise: 8_000_000 }] } } }) : ({ source: {}, snapshot: {} }) }));
vi.mock("../src/services/project-completion.service.js", () => ({ readProjectCompletionSummary: async () => ({ estimateSource: { estimateId: "estimate", estimateVersion: 1 }, approvedOrders: [], scope: [], blockers: sourceState.executionBlockers }) }));

import { createPMWorkflowService } from "../src/services/project-manager/workflow.js";
import { createAuditService } from "../src/services/audit.service.js";
import { createMemoryRepository } from "../src/repositories/memory.js";
import { ProjectModel } from "../src/models/Project.js";
import { UserModel } from "../src/models/User.js";
import { ProjectManagerWorkflowModel, ProjectManagerWorkflowPlanModel, ProjectManagerWorkflowQueryModel } from "../src/models/ProjectManagerWorkflow.js";
import { ProjectManagerEventModel } from "../src/models/ProjectManagerEvent.js";
import { ProjectManagerEvidenceModel } from "../src/models/ProjectManagerEvidence.js";
import { ProjectSnagModel } from "../src/models/ProjectSnag.js";
import { startMongoReplicaSet } from "./helpers/mongo-replica-set.js";

const actor = (id: string): PublicUser => ({ id, role: "site_manager", name: id, email: `${id}@example.test` });
const pm = actor("workflow-manager-a"), other = actor("workflow-manager-b");
const clock = new Date("2026-12-14T08:00:00Z");
const verify = vi.fn(async () => {});
const service = createPMWorkflowService({ audit: createAuditService(createMemoryRepository()), now: () => clock, verifyHandoverDocuments: verify });
let replica: Awaited<ReturnType<typeof startMongoReplicaSet>>;
let sequence = 0;
const base = (view: PMWorkflowView) => ({ expectedVersion: view.version, sourceToken: view.sourceToken, idempotencyKey: `stage-command-${++sequence}` });
async function act(view: PMWorkflowView, command: Record<string, unknown>) { return service.command(pm, "project-a", { ...base(view), ...command }); }
async function setup() {
  let view = await service.read(pm, "project-a");
  view = await act(view, { action: "revise_schedule", totalDays: 40, startDate: "2026-12-14", calendarVersion: 0, reason: "Initial approved execution timing" });
  return act(view, { action: "acknowledge_handover", comments: "Reviewed approved documents" });
}
async function savePassingChecks(view: PMWorkflowView, section: "initial" | "quality") {
  const checks = view.checks.filter(check => section === "initial" ? check.section !== "quality" : check.section === "quality");
  const answers = [];
  for (const check of checks) {
    const evidenceIds: string[] = [];
    if (check.id.endsWith("-photos")) {
      const id = `evidence-${++sequence}`;
      await ProjectManagerEvidenceModel.collection.insertOne({ _id: id, projectId: "project-a", entityId: check.id, kind: "image" } as any); evidenceIds.push(id);
    }
    answers.push({ id: check.id, answer: "pass", remarks: "Verified on site", evidenceIds });
  }
  return act(view, { action: "save_checks", answers });
}
async function ready() {
  let view = await savePassingChecks(await setup(), "initial");
  return act(view, { action: "acknowledge_readiness", comments: "Site is ready to begin", evidenceIds: [] });
}
beforeAll(async () => {
  replica = await startMongoReplicaSet("pm-four-stage-workflow");
  for (const model of [UserModel, ProjectModel, ProjectManagerWorkflowModel, ProjectManagerWorkflowPlanModel, ProjectManagerWorkflowQueryModel, ProjectManagerEventModel, ProjectManagerEvidenceModel]) await model.syncIndexes();
}, 120000);
beforeEach(async () => {
  await replica.clear(); sourceState.approvedDuration = false; sequence = 0; sourceState.token = "a".repeat(64); sourceState.blockers = []; sourceState.executionBlockers = []; sourceState.assignments = []; verify.mockClear();
  await UserModel.create([pm, other].map(user => ({ _id: user.id, name: user.name, email: user.email, emailNormalized: user.email, role: user.role, active: true, passwordHash: "fixture-only" })));
  for (const [id, manager, days] of [["project-a", pm, 40], ["project-b", other, 15]] as const) {
    await ProjectModel.create({ _id: id, name: id, programManagerId: manager.id, assignedDesignerIds: [], clientName: "Fixture client", clientEmail: `${id}@example.test`, clientEmailNormalized: `${id}@example.test`, clientMobile: "9000000000", status: "active", location: "Fixture", completionAuthority: "vendor_client", completionAuthorityVersion: 1, plannedStartAt: clock, plannedEndAt: "2027-03-01T00:00:00Z", actualStartAt: clock,
      executionTiming: { estimateId: "estimate-a", estimateVersion: 1, estimateReviewRoundId: "approved-round", configurationVersion: 0, configurationBases: defaultWorkflowTimelines().bases, band: "below_10_lakh", column: 0, provenance: "activation", startedAt: clock.toISOString(), duration: { status: "calculated", workdays: days }, timezone: "Asia/Kolkata", calculatedDueAt: "2027-02-01T00:00:00Z" } });
  }
});
afterAll(async () => { await replica?.stop(); });

describe("PM four-stage transactional coordinator", () => {
  it("reads legacy records without creating state and denies a different project's manager", async () => {
    const view = await service.read(pm, "project-a");
    expect(view.availability).toBe("unrecorded"); expect(view.suggestedTotalDays).toBe(40);
    expect(await ProjectManagerWorkflowModel.countDocuments()).toBe(0);
    await expect(service.read(other, "project-a")).rejects.toMatchObject({ status: 404 });
    expect((await service.read(other, "project-b")).suggestedTotalDays).toBe(15);
  });
  it("snapshots plans, preserves originals and replays one durable schedule mutation", async () => {
    const originalProject = await ProjectModel.findById("project-a").lean();
    const first = await service.read(pm, "project-a");
    const command = { ...base(first), action: "revise_schedule", startDate: "2026-12-14", totalDays: 40, calendarVersion: 0, reason: "Approved initial timeline" };
    const saved = await service.command(pm, "project-a", command);
    expect(await service.command(pm, "project-a", command)).toEqual(saved);
    const revised = await act(saved, { action: "revise_schedule", startDate: "2026-12-19", totalDays: 15, calendarVersion: 0, reason: "Revised stage planning commitment" });
    expect(revised.plan?.effectiveStartDate).toBe("2026-12-21"); expect(revised.originalPlan?.totalDays).toBe(40);
    expect(revised.planHistory).toHaveLength(2);
    const project = await ProjectModel.findById("project-a").lean();
    expect(project?.actualStartAt?.toISOString()).toBe(clock.toISOString()); expect(project?.executionTiming.duration.workdays).toBe(40);
    expect(project?.executionTiming).toEqual(originalProject?.executionTiming);
    expect(project?.plannedEndAt).toEqual(originalProject?.plannedEndAt);
    await expect(service.command(pm, "project-a", { ...command, reason: "Different command same key" })).rejects.toMatchObject({ status: 409 });
  });
  it("shows malformed historical timing as unavailable without using the server timezone", async () => {
    await ProjectModel.updateOne({ _id: "project-a" }, { $unset: { "executionTiming.timezone": 1 } });
    const view = await service.read(pm, "project-a");
    expect(view.suggestedStartDate).toBeNull(); expect(view.suggestedTotalDays).toBeNull();
    expect(view.allowedActions).not.toContain("revise_schedule");
    expect(await ProjectManagerWorkflowModel.countDocuments()).toBe(0);
  });
  it("enforces acknowledgment, photo evidence and readiness prerequisites on direct commands", async () => {
    let view = await service.read(pm, "project-a");
    await expect(act(view, { action: "acknowledge_readiness", comments: "Ready for work", evidenceIds: [] })).rejects.toMatchObject({ status: 409 });
    view = await setup(); expect(verify).toHaveBeenCalledOnce();
    expect(view.handover.procurementAcknowledgedAt).toBeNull();
    await expect(act(view, { action: "save_checks", answers: [{ id: "inspection-photos", answer: "pass", remarks: "Verified", evidenceIds: [] }] })).rejects.toMatchObject({ status: 409 });
    await ProjectManagerEvidenceModel.collection.insertOne({ _id: "cross-project-image", projectId: "project-b", entityId: "inspection-photos", kind: "image" } as any);
    await expect(act(view, { action: "save_checks", answers: [{ id: "inspection-photos", answer: "pass", remarks: "Verified", evidenceIds: ["cross-project-image"] }] })).rejects.toMatchObject({ status: 409 });
    view = await savePassingChecks(view, "initial");
    view = await act(view, { action: "acknowledge_readiness", comments: "Ready for work", evidenceIds: [] });
    expect(view.stages.find(stage => stage.key === "mobilization")?.status).toBe("completed");
    sourceState.token = "b".repeat(64);
    const stale = await service.read(pm, "project-a"); expect(stale.readiness).toBeNull(); expect(stale.handover.acknowledgement).toBeNull();
    expect(await ProjectManagerEventModel.countDocuments({ action: "acknowledge_handover" })).toBe(1);
  });
  it("tracks mandatory dependencies and requires reopen before a new closure decision", async () => {
    let view = await ready();
    const create = (id: string, dependencyIds: string[] = []) => ({ action: "create_query", recordId: id, title: id, description: "Resolve the design clarification", category: "design_clarification", assignedToId: pm.id, priority: "high", mandatory: true, evidenceIds: [], dependencyIds, sourceId: "approved-line" });
    view = await act(view, create("pm-query-first0001"));
    view = await act(view, create("pm-query-second002", ["pm-query-first0001"]));
    expect(view.stages.find(stage => stage.key === "execution")?.status).toBe("blocked");
    const close = (queryId: string, queryVersion = 1, status = "resolved") => ({ action: "act_query", queryId, queryVersion, status, remarks: "Design clarification recorded", evidenceIds: [] });
    await expect(act(view, close("pm-query-second002"))).rejects.toMatchObject({ status: 409 });
    view = await act(view, close("pm-query-first0001")); view = await act(view, close("pm-query-second002"));
    expect(view.stages.find(stage => stage.key === "execution")?.status).toBe("completed");
    view = await act(view, close("pm-query-first0001", 2, "open"));
    expect(view.queries[0]?.resolvedAt).toBeNull(); expect(view.stages.find(stage => stage.key === "execution")?.status).toBe("blocked");
  });
  it("rejects critical and resolved-but-unverified snags, then records only PM final sign-off", async () => {
    let view = await savePassingChecks(await ready(), "quality");
    await ProjectSnagModel.collection.insertOne({ _id: "critical-snag", projectId: "project-a", version: 1, status: "resolved", severity: "critical" } as any);
    view = await service.read(pm, "project-a");
    await expect(act(view, { action: "sign_off", comments: "Final quality approved", evidenceIds: [] })).rejects.toMatchObject({ status: 409 });
    await ProjectSnagModel.updateOne({ _id: "critical-snag" }, { $set: { status: "verified" }, $inc: { version: 1 } });
    view = await service.read(pm, "project-a");
    view = await act(view, { action: "sign_off", comments: "Final quality approved", evidenceIds: [] });
    expect(view.signoff?.actorId).toBe(pm.id); expect(view.stages[3]?.status).toBe("completed");
    expect(view.approvals.slice(1).every(row => !row.enabled && !row.completed)).toBe(true);
    expect((await ProjectModel.findById("project-a").lean())?.status).toBe("active");
    await ProjectSnagModel.updateOne({ _id: "critical-snag" }, { $set: { status: "open" }, $inc: { version: 1 } });
    expect((await service.read(pm, "project-a")).signoff).toBeNull();
    expect(await ProjectManagerEventModel.countDocuments({ action: "sign_off" })).toBe(1);
  });
  it("serializes simultaneous state commands and rejects changed execution sources", async () => {
    const view = await setup();
    const command = { action: "save_checks", answers: [{ id: "inspection-physical", answer: "pass", remarks: "Inspected", evidenceIds: [] }] };
    const results = await Promise.allSettled([act(view, command), act(view, command)]);
    expect(results.filter(result => result.status === "fulfilled")).toHaveLength(1);
    expect(results.filter(result => result.status === "rejected")).toHaveLength(1);
    const current = await service.read(pm, "project-a"); sourceState.token = "c".repeat(64);
    await expect(act(current, command)).rejects.toMatchObject({ status: 409 });
    await UserModel.updateOne({ _id: pm.id }, { $set: { active: false } });
    await expect(service.read(pm, "project-a")).rejects.toMatchObject({ status: 404 });
  });
  it("preserves inspected quality and PM signature after Client acceptance or an unrelated optional query", async () => {
    sourceState.assignments = [{ _id: "legacy-verified-work", projectId: "project-a", orderRevision: 1, version: 4, status: "submitted_for_client" }];
    let view = await savePassingChecks(await ready(), "quality");
    view = await act(view, { action: "sign_off", comments: "Quality verified before Client review", evidenceIds: [] });
    const signature = view.signoff;
    sourceState.assignments[0] = { ...sourceState.assignments[0]!, version: 5, status: "client_approved" };
    view = await service.read(pm, "project-a");
    expect(view.signoff).toEqual(signature);
    expect(view.checks.filter(check => check.section === "quality").every(check => check.answer === "pass")).toBe(true);
    view = await act(view, { action: "create_query", recordId: "pm-query-optional01", title: "Optional maintenance note", description: "Record future maintenance guidance", category: "vendor", assignedToId: pm.id, priority: "low", mandatory: false, evidenceIds: [], dependencyIds: [], sourceId: null });
    expect(view.signoff).toEqual(signature);
    expect(view.stages[3]?.status).toBe("completed");
  });
  it("reopened indirect dependencies block mandatory query completion", async () => {
    let view = await ready();
    const create = (recordId: string, dependencyIds: string[], mandatory: boolean) => ({ action: "create_query", recordId, title: recordId, description: "Verify linked prerequisite", category: "dependency", assignedToId: pm.id, priority: "normal", mandatory, evidenceIds: [], dependencyIds, sourceId: null });
    const resolve = (queryId: string) => ({ action: "act_query", queryId, queryVersion: 1, status: "resolved", remarks: "Prerequisite verified", evidenceIds: [] });
    view = await act(view, create("pm-query-bottom001", [], false)); view = await act(view, resolve("pm-query-bottom001"));
    view = await act(view, create("pm-query-middle001", ["pm-query-bottom001"], false)); view = await act(view, resolve("pm-query-middle001"));
    view = await act(view, create("pm-query-top000001", ["pm-query-middle001"], true)); view = await act(view, resolve("pm-query-top000001"));
    expect(view.stages[2]?.status).toBe("completed");
    view = await act(view, { action: "act_query", queryId: "pm-query-bottom001", queryVersion: 2, status: "open", remarks: "Prerequisite needs another inspection", evidenceIds: [] });
    expect(view.stages[2]?.status).toBe("blocked");
  });
});

async function recoverableProject() {
  await ProjectModel.updateOne({ _id: "project-a" }, { $unset: { executionTiming: 1 } });
  await WorkflowTimelineConfigurationModel.create({ _id: "organization", version: 1, bases: defaultWorkflowTimelines().bases,
    createdAt: new Date("2026-12-01"), updatedAt: new Date("2026-12-01"), updatedById: "admin" });
  await EstimateClientReviewRoundModel.collection.insertOne({ _id: "recovery-round", estimateId: "estimate-a", estimateVersion: 2, projectId: "project-a",
    status: "approved", decision: "approve", decidedAt: new Date("2026-12-13"), decidedById: "client-a", estimateSnapshot: { lineItems: [{ included: true, amountPaise: 1_000_000 }] } } as any);
  await EstimateModel.collection.insertOne({ _id: "estimate-a", projectId: "project-a", status: "client_approved", designPlanStatus: "approved", designPlanVersion: 4 } as any);
  await ProjectWorkflowTaskModel.collection.insertOne({ assigneeRole: "site_manager", assigneeUserId: pm.id, status: "open", version: 1, _id: "recovery-task", projectId: "project-a", estimateId: "estimate-a", kind: "site_execution", designPlanVersion: 4, preparationOnly: false, openedAt: clock } as any);
  await QuotationDesignHandoffModel.collection.insertOne({ _id: "recovery-handoff", projectId: "project-a", estimateId: "estimate-a", estimateVersion: 2,
    estimateReviewRoundId: "recovery-round", designPlanVersion: 4, occurredAt: new Date("2026-12-13T12:00:00Z") } as any);
}

describe("project-level execution timing recovery", () => {
  it("recovers before stage planning or issued work, returns the refreshed deadline and replays one event", async () => {
    await recoverableProject();
    const view = await service.read(pm, "project-a");
    expect(view.allowedActions).toContain("recover_execution_timing");
    expect(view.plan).toBeNull(); expect(view.readiness).toBeNull();
    expect((await ProjectModel.findById("project-a").lean())?.executionTiming).toBeUndefined();
    const command = { ...base(view), action: "recover_execution_timing", reason: "Recover the original approved project timeline" };
    const result = await service.command(pm, "project-a", command);
    expect(result.executionDeadline).toMatchObject({ status: "ready", workdays: 40, calculation: { provenance: "historical_recovery", configurationVersion: 1, maximumExecutionWorkdays: 64 } });
    expect(result.suggestedTotalDays).toBe(40); expect(result.allowedActions).not.toContain("recover_execution_timing");
    expect(await service.command(pm, "project-a", command)).toEqual(result);
    expect(await ProjectManagerEventModel.countDocuments({ action: "recover_execution_timing" })).toBe(1);
    await expect(service.command(other, "project-a", command)).rejects.toMatchObject({ status: 404 });
  });
  it("rejects changed recovery evidence and missing history without creating workflow state", async () => {
    await recoverableProject();
    const view = await service.read(pm, "project-a");
    await EstimateClientReviewRoundModel.collection.updateOne({ _id: "recovery-round" }, { $set: { "estimateSnapshot.lineItems.0.amountPaise": 2_000_000 } });
    await expect(act(view, { action: "recover_execution_timing", reason: "Recover original timeline" })).rejects.toMatchObject({ status: 409 });
    const fresh = await service.read(pm, "project-a");
    await QuotationDesignHandoffModel.deleteMany({});
    await expect(act(fresh, { action: "recover_execution_timing", reason: "Recover original timeline" })).rejects.toMatchObject({ status: 409 });
    expect(await ProjectManagerWorkflowModel.countDocuments()).toBe(0);
    expect((await ProjectModel.findById("project-a").lean())?.executionTiming).toBeUndefined();
  });
  it("rejects a stale configuration fingerprint before recovery", async () => {
    await recoverableProject();
    const view = await service.read(pm, "project-a");
    await WorkflowTimelineConfigurationModel.updateOne({ _id: "organization" }, { $set: { version: 2,
      bases: defaultWorkflowTimelines().bases.map(base => ({ ...base, executionWorkdays: base.executionWorkdays + 5 })) } });
    await expect(act(view, { action: "recover_execution_timing", reason: "Recover original timeline" })).rejects.toMatchObject({ status: 409 });
    expect((await ProjectModel.findById("project-a").lean())?.executionTiming).toBeUndefined();
    expect(await ProjectManagerWorkflowModel.countDocuments()).toBe(0);
  });
  it("serializes simultaneous project recoveries and caps new plans at the saved row's 30% maximum", async () => {
    await recoverableProject();
    const view = await service.read(pm, "project-a");
    const results = await Promise.allSettled([act(view, { action: "recover_execution_timing", reason: "Recover original timeline one" }), act(view, { action: "recover_execution_timing", reason: "Recover original timeline two" })]);
    expect(results.filter(result => result.status === "fulfilled")).toHaveLength(1);
    let current = await service.read(pm, "project-a");
    current = await act(current, { action: "revise_schedule", startDate: "2026-12-14", totalDays: 40, calendarVersion: 0, reason: "Original stage plan" });
    await expect(act(current, { action: "revise_schedule", startDate: "2026-12-14", totalDays: 65, calendarVersion: 0, reason: "Beyond configured maximum" })).rejects.toMatchObject({ status: 409 });
    const capped = await act(current, { action: "revise_schedule", startDate: "2026-12-14", totalDays: 64, calendarVersion: 0, reason: "Within original configured maximum" });
    expect(capped.plan?.totalDays).toBe(64);
    expect((await ProjectModel.findById("project-a").lean())?.executionTiming.duration.workdays).toBe(40);
  });
});


it("shows legacy estimates on reads without enabling planning or storing them in command history", async () => {
  sourceState.approvedDuration = true;
  await ProjectModel.updateOne({ _id: "project-a" }, { $unset: { executionTiming: 1 } });
  await WorkflowTimelineConfigurationModel.create({ _id: "organization", version: 2, bases: defaultWorkflowTimelines().bases, createdAt: clock, updatedAt: clock, updatedById: "admin" });
  const view = await service.read(pm, "project-a");
  expect(view.executionDurationEstimate).toMatchObject({ status: "ready", workdays: 40 });
  expect(view.executionDeadline?.date).toBeNull();
  expect(view.suggestedStartDate).toBeNull(); expect(view.suggestedTotalDays).toBeNull();
  expect(view.allowedActions).not.toContain("revise_schedule");
  expect(view.allowedActions).not.toContain("recover_execution_timing");
  await expect(act(view, { action: "revise_schedule", totalDays: 40, startDate: "2026-12-14", calendarVersion: 0, reason: "Not an approved baseline" })).rejects.toMatchObject({ status: 409 });
  const command = { ...base(view), action: "create_query", recordId: "pm-query-estimate01", title: "Historical evidence", description: "Review original timing evidence", category: "dependency", assignedToId: pm.id, priority: "normal", mandatory: false, evidenceIds: [], dependencyIds: [], sourceId: null };
  const result = await service.command(pm, "project-a", command);
  expect(result.executionDurationEstimate).toBeUndefined();
  expect(await service.command(pm, "project-a", command)).toEqual(result);
  expect((await ProjectManagerEventModel.findOne({ action: "create_query" }).lean())?.result).not.toHaveProperty("executionDurationEstimate");
  expect((await service.read(pm, "project-a")).executionDurationEstimate?.workdays).toBe(40);
  expect(await ProjectManagerWorkflowPlanModel.countDocuments()).toBe(0);
  expect((await ProjectModel.findById("project-a").lean())?.executionTiming).toBeUndefined();
});
