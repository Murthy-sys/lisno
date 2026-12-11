import type { ProcurementDashboard, ProcurementDashboardProject, ProcurementPipelineStage } from "../../../../shared/procurement/dashboard";

export interface ProcurementDashboardExportFilters {
  search: string;
  stage: string;
  sort: string;
}

const pipelineLabels: Record<ProcurementPipelineStage, string> = {
  estimation: "Estimation",
  estimation_approval: "Estimation approval",
  design_approval: "Design approval",
  initial_payment: "Initial client payment"
};

/** Quote every field and neutralize formulas, including hidden leading control characters. */
function csvCell(value: string | number | null): string {
  const text = value === null ? "" : String(value);
  const safe = /^[\s\u0000-\u001f\u007f-\u009f]*[=+@-]/u.test(text) ? `'${text}` : text;
  return `"${safe.replaceAll('"', '""')}"`;
}

export function buildProcurementDashboardCsv(
  data: ProcurementDashboard,
  filteredProjects: ProcurementDashboardProject[],
  filters: ProcurementDashboardExportFilters
): string {
  const rows: Array<Array<string | number | null>> = [
    ["Procurement dashboard report"],
    ["Snapshot timestamp", data.serverNow],
    ["Timezone", data.timezone],
    ["Scope", "Summary and stages: current authorized portfolio. Activity: last 28 days. Project rows: current filters."],
    ["Search", filters.search],
    ["Stage filter", filters.stage],
    ["Sort", filters.sort],
    [],
    ["Current portfolio summary", "Projects"],
    ["Total projects", data.summary.totalProjects],
    ["Procurement ready", data.summary.procurementReady],
    ["Purchase orders (projects at purchase-order stage)", data.summary.purchaseOrders],
    ["In pre-procurement", data.summary.preProcurement],
    ["Completed projects", data.summary.completed],
    [],
    ["Current stage distribution", "Projects"],
    ...data.stageDistribution.map(bucket => [bucket.label, new Set(bucket.projectIds).size]),
    [],
    ["Projects handled: last 28 days"],
    ["Counting rule", "Distinct projects within each week; a project can appear in multiple weeks."],
    ["Week starts", "Week ends", "Projects"],
    ...data.weeks.map(week => [week.startsOn, week.endsOn, new Set(week.projectIds).size]),
    [],
    ["Upcoming projects by current step", "Projects"],
    ...data.pipeline.map(bucket => [pipelineLabels[bucket.stage], new Set(bucket.projectIds).size]),
    [],
    ["Filtered projects", filteredProjects.length],
    ["Project", "Project ID", "Current stage", "Last procurement activity"]
  ];
  rows.push(...filteredProjects.map(project => [project.name, project.projectNumber, project.status, project.latestActivityAt]));
  return `\uFEFF${rows.map(row => row.map(csvCell).join(",")).join("\r\n")}\r\n`;
}

export function downloadProcurementDashboardCsv(
  data: ProcurementDashboard,
  filteredProjects: ProcurementDashboardProject[],
  filters: ProcurementDashboardExportFilters
): void {
  const blob = new Blob([buildProcurementDashboardCsv(data, filteredProjects, filters)], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `procurement-dashboard-${data.serverNow.slice(0, 10).replace(/[^0-9-]/g, "")}.csv`;
  try {
    document.body.append(anchor);
    anchor.click();
  } finally {
    anchor.remove();
    // Leave one task for the browser to start the download before releasing its URL.
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }
}
