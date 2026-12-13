import { describe, expect, it } from "vitest";
import { calculateDesignerCostingDuration, calculateWorkflowCostingDuration } from "../src/domain/designer-custom-costing-duration.js";
import { createExecutionTimingSnapshot, executionScheduleConstraints, scheduleBoundsError } from "../src/domain/execution-timing.js";
import { defaultWorkflowTimelines } from "../src/contracts/workflow-timelines.js";
import { executionPriorityCutoff } from "../src/domain/execution-priority-deadline.js";

const configuration = defaultWorkflowTimelines();
const start = "2026-10-08T09:00:00Z";
const snapshot = (lines = [{ included: true, amountPaise: 100000 }], timezone = "Asia/Kolkata") => createExecutionTimingSnapshot({
  estimateId: "estimate-a", estimateVersion: 3, estimateReviewRoundId: "round-a", lineItems: lines, configuration,
  timezone, policyVersion: 0, startedAt: start, createdAt: start, createdById: "actor-a" });
const constraints = (overrides: Partial<Parameters<typeof executionScheduleConstraints>[0]> = {}) => executionScheduleConstraints({
  timing: snapshot(), actualStartAt: start, plannedEndAt: "2026-12-31T00:00:00Z", priority: { priority: "p3", startedAt: start,
    originalDueAt: executionPriorityCutoff(new Date(start), "p3", "Asia/Kolkata").toISOString(), timezone: "Asia/Kolkata" },
  sourceAvailable: true, sourceIdentity: ["order-a", 1, "source-a"], policyVersion: 0, timezone: "Asia/Kolkata", now: new Date(start), ...overrides });

describe("Execution calculation matches finalized Design selection", () => {
  it.each([[99_999_999, 40], [100_000_000, 50], [150_000_000, 70], [200_000_000, 80], [250_000_000, 80]])("selects Execution band for %i paise", (amountPaise, days) => {
    const input = { lineItems: [{ included: true, amountPaise }] };
    expect(calculateWorkflowCostingDuration(input, configuration, { phase: "execution", capCustomPercentage: true }).workdays).toBe(days);
    expect(calculateDesignerCostingDuration(input, configuration).workdays).not.toBe(days);
  });
  it.each([[80_000_000, 40], [120_000_000, 50], [175_000_000, 70], [225_000_000, 80]])("caps %i paise at its own Execution row's 30 column", (total, base) => {
    const lineItems = [{ included: true, amountPaise: total - 1_000 }, { included: true, amountPaise: 1_000, source: "configuration", itemType: "main_line", customizationType: "custom" }];
    const result = calculateWorkflowCostingDuration({ lineItems }, configuration, { phase: "execution", capCustomPercentage: true });
    expect(result).toMatchObject({ column: 30, workdays: Math.ceil(base * 1.6) });
  });
  it("uses the same quotient, pending column, capped selection and unavailable totals", () => {
    for (const lineItems of [
      [{ included: true, amountPaise: 9_500_000 }, { included: true, amountPaise: 500_000, source: "configuration", itemType: "main_line", customizationType: "custom" }],
      [{ included: true, amountPaise: 9_990_000 }, { included: true, amountPaise: 10_000, source: "configuration", itemType: "main_line", customizationType: "custom" }],
      [{ included: true, amountPaise: 9_500_000 }, { included: true, amountPaise: null, source: "configuration", itemType: "main_line", customizationType: "custom" }],
      [{ included: true, amountPaise: -1 }], [{ included: true, amountPaise: 250_000_001 }]
    ]) {
      const design = calculateWorkflowCostingDuration({ lineItems }, configuration, { phase: "design", capCustomPercentage: true });
      const execution = calculateWorkflowCostingDuration({ lineItems }, configuration, { phase: "execution", capCustomPercentage: true });
      expect(execution.status).toBe(design.status);
      expect(execution.column).toBe(design.column);
      expect(calculateDesignerCostingDuration({ lineItems }, configuration, { capCustomPercentage: true })).toEqual({ status: design.status, workdays: design.workdays });
      if (execution.status !== "unavailable") expect(execution.workdays).toBe(Math.ceil(40 * (100 + 2 * execution.column!) / 100));
    }
  });
  it("preserves PMC before-GST valuation and custom column boundaries", () => {
    const custom = (amountPaise: number | null) => ({ included: true, amountPaise, source: "configuration", itemType: "main_line", customizationType: "custom" });
    const execution = (lineItems: Parameters<typeof calculateWorkflowCostingDuration>[0]["lineItems"]) => calculateWorkflowCostingDuration({ lineItems }, configuration, { phase: "execution", capCustomPercentage: true });
    expect(execution([{ included: true, amountPaise: 9_500_000 }, custom(500_000)])).toMatchObject({ column: 20, workdays: 56 });
    expect(execution([{ included: true, amountPaise: 9_500_001 }, custom(500_000)])).toMatchObject({ column: 25, workdays: 60 });
    expect(execution([{ included: true, amountPaise: 14_500_001 }, custom(500_000)])).toMatchObject({ column: 30, workdays: 64 });
    expect(execution([{ included: true, amountPaise: 1_000_000 }, custom(null)])).toMatchObject({ column: 5, workdays: 44, status: "tentative" });
    const pmc = { ...custom(50_000), pricingMode: "pmc", pmcMarginSnapshot: { vendorAmountPaise: 450_000 } };
    expect(execution([{ included: true, amountPaise: 9_500_000 }, pmc])).toMatchObject({ column: 20, workdays: 56, projectValuePaise: 10_000_000 });
    expect(execution([{ included: true, amountPaise: 9_500_000 }, { ...pmc, pmcMarginSnapshot: null }]).status).toBe("unavailable");
  });
  it("normalizes missing included as finalized Design does and freezes config evidence", () => {
    const saved = createExecutionTimingSnapshot({ estimateId: "a", estimateVersion: 1, estimateReviewRoundId: "r", lineItems: [{ amountPaise: 1000 }], configuration,
      timezone: "Asia/Kolkata", policyVersion: 0, startedAt: start, createdAt: start, createdById: "u" });
    expect(saved.duration).toEqual({ status: "calculated", workdays: 40 });
    expect(saved.configurationBases).not.toBe(configuration.bases);
    expect(saved.calculatedDueAt).toBe("2026-12-03T09:00:00.000Z");
  });
});
describe("authoritative schedule bounds", () => {
  it("preserves P1/P2/P3 2/4/7 weekdays and includes final local day", () => {
    expect(["p1", "p2", "p3"].map(p => executionPriorityCutoff(new Date(start), p as "p1", "Asia/Kolkata").toISOString().slice(0, 10))).toEqual(["2026-10-12", "2026-10-14", "2026-10-19"]);
    const bounds = constraints();
    expect(bounds.latestFinishDate).toBe("2026-10-19");
    expect(scheduleBoundsError(bounds, "2026-10-10", "2026-10-19")).toBeNull(); // Weekend site work is allowed.
    expect(scheduleBoundsError(bounds, "2026-10-10", "2026-10-20")).toMatch(/on or before/);
    expect(scheduleBoundsError(bounds, "2026-10-07", "2026-10-08")).toMatch(/on or after/);
  });
  it("uses earlier project commitment and treats rolling today independently from the stable token", () => {
    const original = constraints({ plannedEndAt: "2026-10-11T20:00:00Z" });
    expect(original.latestFinishDate).toBe("2026-10-12");
    const later = constraints({ plannedEndAt: "2026-10-11T20:00:00Z", now: new Date("2026-10-13T00:00:00Z") });
    expect(later.version).toBe(original.version);
    expect(later.status).toBe("unavailable");
    expect(later.blockers.join(" ")).toMatch(/expired/);
  });
  it("does not require a separate manual commitment when immutable execution and priority bounds are available", () => {
    const result = constraints({ plannedEndAt: null });
    expect(result.status).toBe("ready");
    expect(result.plannedProjectDueDate).toBeNull();
    expect(result.latestFinishDate).toBe("2026-10-19");
  });
  it("fails closed for missing evidence and same-day altered start timestamp", () => {
    expect(constraints({ timing: null }).status).toBe("unavailable");
    expect(constraints({ priority: null }).status).toBe("unavailable");
    expect(constraints({ actualStartAt: "2026-10-08T08:00:00Z" }).status).toBe("unavailable");
    expect(constraints({ sourceAvailable: false }).status).toBe("unavailable");
  });
});
