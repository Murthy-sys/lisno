import type { DashboardOverrunRow, DashboardOverruns } from "../contracts/super-admin-dashboard.js";
import type { ProjectFinanceBucketDto } from "../services/project-finance.service.js";

const MAX_OVERRUN_ROWS = 50;

/** Use the same authorized, one-bucket-per-project snapshot as the Finance subtotal. */
export function dashboardOverruns(buckets: readonly ProjectFinanceBucketDto[]): DashboardOverruns {
  const projects: DashboardOverrunRow[] = [];
  let verifiedProjectCount = 0;
  let overApprovedCount = 0;
  let usableExcessPaise = 0;
  let approvedExcessPaise = 0;

  for (const bucket of buckets) {
    const { projectId, projectName, approvedSubtotalPaise, costBudgetPaise, recordedCostPaise, overheadPaise, commitmentBudget } = bucket;
    const { budgetUsedPaise } = commitmentBudget;
    if (commitmentBudget.status !== "ready" || budgetUsedPaise === null || bucket.vendorExpenses?.unresolved) continue;
    verifiedProjectCount++;

    // Usage already includes ledger overheads and the unpaid portion of commitments.
    // Calculate each deficit first so a surplus in another project cannot offset it.
    const usableExcess = budgetUsedPaise - costBudgetPaise;
    if (usableExcess <= 0) continue;
    const approvedExcess = Math.max(0, budgetUsedPaise - approvedSubtotalPaise);
    if (approvedExcess > 0) overApprovedCount++;
    usableExcessPaise += usableExcess;
    approvedExcessPaise += approvedExcess;
    projects.push({
      projectId, projectName, approvedSubtotalPaise, costBudgetPaise, budgetUsedPaise,
      recordedCostPaise, overheadPaise, usableExcessPaise: usableExcess, approvedExcessPaise: approvedExcess
    });
  }

  if (!Number.isSafeInteger(usableExcessPaise) || !Number.isSafeInteger(approvedExcessPaise)) {
    throw new TypeError("Dashboard budget overruns exceed safe integer paise.");
  }
  projects.sort((a, b) => b.usableExcessPaise - a.usableExcessPaise ||
    (a.projectId < b.projectId ? -1 : a.projectId > b.projectId ? 1 : 0));
  return {
    verifiedProjectCount,
    excludedProjectCount: buckets.length - verifiedProjectCount,
    overBudgetCount: projects.length,
    overApprovedCount,
    usableExcessPaise,
    approvedExcessPaise,
    projects: projects.slice(0, MAX_OVERRUN_ROWS)
  };
}
