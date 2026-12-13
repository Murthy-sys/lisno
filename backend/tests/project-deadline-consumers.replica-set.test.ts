import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { startMongoReplicaSet } from "./helpers/mongo-replica-set.js";
import { ProjectModel } from "../src/models/Project.js";
import { DashboardHeadlineObservationModel } from "../src/models/DashboardHeadlineObservation.js";
import { demoSeedData } from "../src/seed/data.js";
import { memoryHeadlineCounts, collectMongoHeadlineObservation, listMongoHeadlineObservations } from "../src/repositories/dashboard-headline-history.js";
import { memorySuperAdminDashboardProjects, mongoSuperAdminDashboardProjects } from "../src/repositories/super-admin-dashboard.js";
import { dashboardHeadlineHistory } from "../src/domain/dashboard-headline-history.js";
import { dashboardComparisonWindow } from "../src/domain/super-admin-dashboard.js";
import type { ProjectRecord } from "../src/repositories/types.js";

let replica: Awaited<ReturnType<typeof startMongoReplicaSet>>;
const observedAt = "2026-12-12T12:00:00.000Z";
const start = "2026-11-01T09:00:00.000Z";
beforeAll(async () => { replica = await startMongoReplicaSet("project-deadline-consumers"); }, 120_000);
beforeEach(async () => { await replica.clear(); });
afterAll(async () => { await replica?.stop(); });
function project(id: string, date: string | null, verified = false): ProjectRecord {
  return { ...structuredClone(demoSeedData.projects[0]!), id, name: id, status: "active", actualStartAt: start,
    plannedEndAt: date, actualEndAt: null, initiatingDesignerId: null, managerId: null, assignedDesignerIds: [],
    ...(verified && date ? { plannedEndProvenance: { source: "manual" as const, date, recordedAt: start, recordedById: "deadline-author" } } : {}) };
}
function seedWith(projects: ProjectRecord[]) {
  const seed = structuredClone(demoSeedData);
  seed.projects = projects; seed.tasks = []; seed.estimateSummaries = []; seed.leads = [];
  seed.projectWorkflowAssignments = [];
  return seed;
}
async function insert(projects: ProjectRecord[]) { await ProjectModel.collection.insertMany(projects.map(p => ({ ...p, _id: p.id, plannedEndAt: p.plannedEndAt ? new Date(p.plannedEndAt) : null, actualStartAt: new Date(start), actualEndAt: p.actualEndAt ? new Date(p.actualEndAt) : null })) as never); }

describe("operational project deadline consumers", () => {
  it("excludes unproven and missing dates from memory/Mongo risk, counts and deadline sorting", async () => {
    const projects = [project("unverified", "2026-01-01T00:00:00.000Z"), project("absent", null),
      project("manual", "2026-12-01T00:00:00.000Z", true), project("scheduled", "2026-01-02T00:00:00.000Z")];
    projects[3]!.executionTiming = { duration: { status: "calculated", workdays: 40 }, startedAt: start,
      calculatedDueAt: "2026-12-20T00:00:00.000Z", timezone: "Asia/Kolkata" } as ProjectRecord["executionTiming"];
    const seed = seedWith(projects); await insert(projects);
    const filters = { limit: 20, offset: 0, sort: "deadline_asc" as const };
    const memory = memorySuperAdminDashboardProjects(seed, observedAt, filters);
    const mongo = await mongoSuperAdminDashboardProjects(observedAt, filters);
    const summary = (rows: typeof memory.items) => rows.map(row => ({ id: row.projectId, date: row.plannedEndAt, overdue: row.risk.factors.some(f => f.reasonCode === "project_deadline_overdue") }));
    expect(summary(mongo.items)).toEqual(summary(memory.items));
    expect(summary(memory.items)).toEqual([
      { id: "manual", date: "2026-12-01T00:00:00.000Z", overdue: true },
      { id: "scheduled", date: "2026-12-20T00:00:00.000Z", overdue: false },
      { id: "absent", date: null, overdue: false }, { id: "unverified", date: null, overdue: false }
    ]);
    const riskFilters = { ...filters, riskFactor: "schedule" as const };
    expect((await mongoSuperAdminDashboardProjects(observedAt, riskFilters)).items.map(r => r.projectId)).toEqual(["manual"]);
    expect(memory.items.filter(row => row.plannedEndAt === null).map(row => row.risk.level)).toEqual(["gray", "gray"]);
    expect(mongo.items.filter(row => row.plannedEndAt === null).map(row => row.risk.level)).toEqual(["gray", "gray"]);
    expect(memoryHeadlineCounts(projects, observedAt).liveOverdue).toBe(1);
    await collectMongoHeadlineObservation(observedAt);
    expect((await listMongoHeadlineObservations(observedAt, observedAt))[0]).toMatchObject({ definitionVersion: 2, counts: { liveOverdue: 1 } });
    expect((await ProjectModel.findById("unverified").lean())!.plannedEndAt!.toISOString()).toBe("2026-01-01T00:00:00.000Z");
  });

  it("keeps old headline observations immutable and non-comparable to the new definition", async () => {
    const slot = "2026-12-12T12:00:00.000Z";
    const old = { _id: `1:${slot}`, definitionVersion: 1 as const, slot, observedAt, counts: { total: 1, completed: 0, active: 1, onHold: 0, liveOverdue: 1 }, reason: null };
    await DashboardHeadlineObservationModel.create(old);
    const projects = [project("legacy", "2026-01-01T00:00:00.000Z")]; await insert(projects);
    await collectMongoHeadlineObservation(observedAt);
    expect(await DashboardHeadlineObservationModel.countDocuments()).toBe(2);
    expect((await DashboardHeadlineObservationModel.findById(old._id).lean())!.counts.liveOverdue).toBe(1);
    const rows = await listMongoHeadlineObservations(observedAt, observedAt);
    expect(rows).toHaveLength(1); expect(rows[0]!.counts.liveOverdue).toBe(0);
    const oldOnly = dashboardHeadlineHistory(dashboardComparisonWindow(new Date(observedAt), 7), [old]);
    expect(oldOnly.definitionVersion).toBe(2);
    expect(oldOnly.current.every(point => point.counts.total === null)).toBe(true);
  });
});
