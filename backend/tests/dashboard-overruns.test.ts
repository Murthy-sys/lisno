import { describe, expect, it } from "vitest";
import { dashboardOverruns } from "../src/domain/dashboard-overruns.js";
import type { ProjectFinanceBucketDto } from "../src/services/project-finance.service.js";

function bucket(projectId: string, approvedSubtotalPaise: number, used: number | null,
  recordedCostPaise = used ?? 0, overheadPaise = 0): ProjectFinanceBucketDto {
  return {
    projectId, projectName: "Same name", approvedSubtotalPaise, costBudgetPaise: approvedSubtotalPaise * 0.8,
    recordedCostPaise, overheadPaise,
    commitmentBudget: { status: used === null ? "needs_reconciliation" : "ready", budgetUsedPaise: used }
  } as ProjectFinanceBucketDto;
}

describe("dashboard budget overruns", () => {
  it("counts committed work once, including overhead and a later covered advance", () => {
    for (const advance of [0, 2_000_000]) {
      const result = dashboardOverruns([
        bucket("assigned", 10_000_000, 9_000_000, 500_000 + advance, 500_000),
        bucket("surplus", 30_000_000, 1_000_000),
        bucket("unresolved", 0, null, 15_000_000)
      ]);
      expect(result).toEqual({
        verifiedProjectCount: 2, excludedProjectCount: 1, overBudgetCount: 1, overApprovedCount: 0,
        usableExcessPaise: 1_000_000, approvedExcessPaise: 0,
        projects: [{
          projectId: "assigned", projectName: "Same name", approvedSubtotalPaise: 10_000_000,
          costBudgetPaise: 8_000_000, budgetUsedPaise: 9_000_000, recordedCostPaise: 500_000 + advance,
          overheadPaise: 500_000, usableExcessPaise: 1_000_000, approvedExcessPaise: 0
        }]
      });
    }
  });

  it("separates the two thresholds and exposes recorded costs for incurred overruns", () => {
    const result = dashboardOverruns([bucket("incurred", 10_000_000, 10_500_000, 10_500_000, 500_000)]);
    expect(result).toMatchObject({
      overBudgetCount: 1, overApprovedCount: 1, usableExcessPaise: 2_500_000, approvedExcessPaise: 500_000,
      projects: [{ recordedCostPaise: 10_500_000, usableExcessPaise: 2_500_000, approvedExcessPaise: 500_000 }]
    });
  });

  it("uses strict thresholds even at zero and retains a one-paise excess", () => {
    const result = dashboardOverruns([
      bucket("at-usable", 100, 80), bucket("at-approved", 100, 100),
      bucket("zero", 0, 0), bucket("one", 0, 1)
    ]);
    expect(result).toMatchObject({ verifiedProjectCount: 4, overBudgetCount: 2, overApprovedCount: 1,
      usableExcessPaise: 21, approvedExcessPaise: 1 });
    expect(result.projects.map(row => row.projectId)).toEqual(["at-approved", "one"]);
  });

  it("distinguishes unverified projects from a verified zero", () => {
    expect(dashboardOverruns([bucket("excluded", 100, null)])).toMatchObject({
      verifiedProjectCount: 0, excludedProjectCount: 1, projects: []
    });
    expect(dashboardOverruns([bucket("verified", 100, 0)])).toMatchObject({
      verifiedProjectCount: 1, excludedProjectCount: 0, overBudgetCount: 0, projects: []
    });
  });

  it("computes totals before bounding rows and resolves ties by stable ID", () => {
    const projects = Array.from({ length: 51 }, (_, i) => bucket(String(151 - i), 100, 101));
    const result = dashboardOverruns([...projects, bucket("highest", 100, 102)]);
    expect(result).toMatchObject({ verifiedProjectCount: 52, overBudgetCount: 52, overApprovedCount: 52,
      usableExcessPaise: 1093, approvedExcessPaise: 53 });
    expect(result.projects).toHaveLength(50);
    expect(result.projects.slice(0, 3).map(row => row.projectId)).toEqual(["highest", "101", "102"]);
    expect(result.projects.at(-1)?.projectId).toBe("149");
  });

  it("rejects unsafe portfolio totals", () => {
    const projects = Array.from({ length: 1001 }, (_, i) => bucket(String(i), 0, 9_000_000_000_000));
    expect(() => dashboardOverruns(projects)).toThrow(/safe integer paise/);
  });
});
