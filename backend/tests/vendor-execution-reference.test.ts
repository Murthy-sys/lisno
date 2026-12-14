import { describe, expect, it } from "vitest";
import type { ExecutionWork } from "../src/contracts/vendor-execution.js";
import { executionCommandSchema, executionQuerySchema, sortVendorExecution, vendorExecutionQuerySchema, vendorExecutionSummary } from "../src/domain/vendor-execution.js";
import { EXECUTION_QUERIES, EXECUTION_SCHEMAS } from "../src/openapi/vendor-execution.js";

const row = (id: string, overrides: Partial<ExecutionWork> = {}) => ({ id, itemName: id, status: "assigned", acknowledgedAt: null, schedule: null, proposedSchedule: null, ...overrides }) as ExecutionWork;
const confirmed = (finishDate: string) => ({ startDate: "2026-10-01", finishDate, revision: 1, confirmedAt: "2026-10-01T00:00:00Z", confirmedById: "pm" });

describe("vendor reference summary and ordering", () => {
  it("validates sorting only for the vendor list without changing old defaults", () => {
    expect(vendorExecutionQuerySchema.parse({}).sort).toBeUndefined();
    for (const sort of ["due_asc", "due_desc", "work_name_asc"]) {
      expect(vendorExecutionQuerySchema.parse({ sort }).sort).toBe(sort);
      expect(executionQuerySchema.safeParse({ sort }).success).toBe(false);
    }
    expect(vendorExecutionQuerySchema.safeParse({ sort: "other" }).success).toBe(false);
  });
  it("counts overlapping recorded milestones, excluding merely proposed schedules", () => {
    expect(vendorExecutionSummary([
      row("a", { status: "in_progress", acknowledgedAt: "2026-10-01T00:00:00Z", schedule: confirmed("2026-10-05") }),
      row("b", { acknowledgedAt: "2026-10-01T00:00:00Z", proposedSchedule: { startDate: "2026-10-02", finishDate: "2026-10-06", reason: null } }),
      row("c")
    ])).toEqual({ total: 3, inProgress: 1, acknowledged: 2, scheduled: 1 });
    expect(vendorExecutionSummary([])).toEqual({ total: 0, inProgress: 0, acknowledged: 0, scheduled: 0 });
  });
  it("uses confirmed dates before proposals, unknown dates last and stable ID ties", () => {
    const items = [row("unknown-b"), row("late", { schedule: confirmed("2026-10-10"), proposedSchedule: { startDate: "2026-10-01", finishDate: "2026-10-02", reason: null } }), row("tie-b", { schedule: confirmed("2026-10-05") }), row("unknown-a"), row("tie-a", { proposedSchedule: { startDate: "2026-10-01", finishDate: "2026-10-05", reason: null } })];
    expect(sortVendorExecution(items, "due_asc").map(item => item.id)).toEqual(["tie-a", "tie-b", "late", "unknown-a", "unknown-b"]);
    expect(sortVendorExecution(items, "due_desc").map(item => item.id)).toEqual(["late", "tie-a", "tie-b", "unknown-a", "unknown-b"]);
    expect(sortVendorExecution(items)).toEqual(items);
    expect(items[0]?.id).toBe("unknown-b");
  });
  it("never sorts reference dates or historical pending proposals as deadlines", () => {
    const reference = row("reference", { dateMode: "reference", referenceDates: { startDate: null, finishDate: "2020-01-01", updatedAt: "2026-10-01T00:00:00Z", updatedById: "vendor" }, proposedSchedule: { startDate: "2020-01-01", finishDate: "2020-01-02", reason: null } });
    expect(sortVendorExecution([reference, row("schedule", { dateMode: "schedule", schedule: confirmed("2026-10-05") })], "due_asc").map(item => item.id)).toEqual(["schedule", "reference"]);
  });
  it("accepts independently omitted or null reference dates while keeping confirmation strict", () => {
    const base = { action: "propose_schedule", expectedVersion: 1, idempotencyKey: "reference-dates-key" };
    for (const dates of [{}, { startDate: null }, { finishDate: null }, { startDate: "2026-01-01" }, { finishDate: "2026-01-01" }]) expect(executionCommandSchema.safeParse({ ...base, ...dates }).success).toBe(true);
    expect(executionCommandSchema.safeParse({ ...base, startDate: "2026-02-30" }).success).toBe(false);
    expect(executionCommandSchema.safeParse({ ...base, action: "confirm_schedule", startDate: null, finishDate: null, proposalRevision: 1, constraintsVersion: "current" }).success).toBe(false);
  });
  it("sorts names without case distinctions with assignment IDs as deterministic ties", () => {
    expect(sortVendorExecution([row("b", { itemName: "Alpha" }), row("z", { itemName: "Zulu" }), row("a", { itemName: "alpha" })], "work_name_asc").map(item => item.id)).toEqual(["a", "b", "z"]);
  });
  it("documents optional vendor-only sorting and additive summary without changing existing required fields", () => {
    expect(EXECUTION_QUERIES["GET /vendor/work/execution"]?.find(query => query.name === "sort")).toMatchObject({ required: false, schema: { enum: ["due_asc", "due_desc", "work_name_asc"] } });
    expect(EXECUTION_QUERIES["GET /projects/:projectId/execution"]?.some(query => query.name === "sort")).toBe(false);
    expect(EXECUTION_SCHEMAS.ExecutionPage.required).not.toContain("vendorSummary");
    expect(EXECUTION_SCHEMAS.ExecutionPage.properties.vendorSummary).toEqual({ $ref: "#/components/schemas/VendorExecutionSummary" });
  });
});
