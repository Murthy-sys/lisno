import { Link } from "react-router-dom";

import { DashboardDataChart } from "./DashboardDataChart";
import { calendarRows, chartUtcDate, formatChartValue, getVisibleDashboardChartDataset, type DashboardChartDataset } from "./dashboardChartData";
import { formatPaise } from "./dashboardPresentation";
import type { DashboardBudgetHistory, DashboardOverrunRow, DashboardOverruns, SuperAdminDashboardOverview } from "./superAdminDashboardApi";
import "./dashboard-budget-usage.css";

const amount = (value: number | null) => Number.isSafeInteger(value) ? value : null;
const money = (value: number | null) => formatChartValue(amount(value), "paise");

export function budgetHistoryDataset(data: SuperAdminDashboardOverview, history: DashboardBudgetHistory): DashboardChartDataset {
  const source: DashboardChartDataset = {
    id: "dashboard-budget-history", title: "Budget usage over time", kind: "line", unit: "paise", column: "Date (UTC)",
    subtitle: "Cumulative balances at the end of each UTC day.",
    series: [{ id: "usage", label: "Budget used" }, { id: "payments", label: "Actual vendor payments" }],
    rows: history.days.map(point => ({
      id: point.date.slice(0, 10), label: chartUtcDate(point.date),
      values: [amount(point.budgetUsedPaise), amount(point.vendorPaymentsPaise)]
    }))
  };
  const rows = calendarRows(data, source);
  return {
    ...source, rows,
    partialReason: rows.some(row => row.values.includes(null)) ? "Gaps mark dates with incomplete financial records." : undefined,
    footnote: rows.length ? `${rows[0].label} to ${rows[rows.length - 1].label} · UTC` : undefined
  };
}

function Coverage({ verifiedProjectCount: verified, excludedProjectCount: excluded }: Pick<DashboardOverruns, "verifiedProjectCount" | "excludedProjectCount">) {
  return excluded > 0 ? <p className="dashboard-support-note">Includes {verified} of {verified + excluded} projects. {excluded} excluded pending reconciliation.</p> : null;
}

export function DashboardBudgetHistoryChart({ data, history, periodExpenses }: {
  data: SuperAdminDashboardOverview; history: DashboardBudgetHistory; periodExpenses: number | null;
}) {
  if (!history.verifiedProjectCount) return <p className="dashboard-support-note" role="status">
    {history.excludedProjectCount ? `Budget history unavailable. All ${history.excludedProjectCount} projects need reconciliation.` : "No projects in this period."}
  </p>;
  const dataset = budgetHistoryDataset(data, history);
  const closing = dataset.rows.at(-1);
  return <div className="dashboard-budget-history">
    {getVisibleDashboardChartDataset(dataset) ? <DashboardDataChart dataset={dataset} presentation="overview" />
      : <p className="dashboard-support-note" role="status">Budget history unavailable for this period.</p>}
    <Coverage {...history} />
    <table aria-label="Opening and closing balances" className="dashboard-budget-balances">
      <thead><tr><th scope="col">Cumulative</th><th scope="col">Opening</th><th scope="col">Closing</th></tr></thead>
      <tbody>
        <tr><th scope="row">Budget used</th><td>{money(history.opening.budgetUsedPaise)}</td><td>{money(closing?.values[0] ?? null)}</td></tr>
        <tr><th scope="row">Vendor payments</th><td>{money(history.opening.vendorPaymentsPaise)}</td><td>{money(closing?.values[1] ?? null)}</td></tr>
      </tbody>
    </table>
    <p className="dashboard-support-note">Recorded expenses during this period <strong>{money(periodExpenses)}</strong></p>
  </div>;
}

function OverrunProject({ row, canReadProjects }: { row: DashboardOverrunRow; canReadProjects: boolean }) {
  const incurred = row.recordedCostPaise > row.costBudgetPaise;
  const approvedIncurred = row.recordedCostPaise > row.approvedSubtotalPaise;
  return <li>
    <strong>{canReadProjects ? <Link to={`/admin/projects/${encodeURIComponent(row.projectId)}`}>{row.projectName}</Link> : row.projectName}</strong>
    <p>{incurred ? "Recorded costs exceed usable budget." : "Outstanding commitments push usage above usable budget."}
      {row.approvedExcessPaise > 0 ? approvedIncurred ? " Recorded costs exceed the full approved budget." : " Usage including commitments exceeds the full approved budget." : null}</p>
    <dl>
      <div><dt>Approved excl. GST</dt><dd>{formatPaise(row.approvedSubtotalPaise)}</dd></div>
      <div><dt>Usable budget</dt><dd>{formatPaise(row.costBudgetPaise)}</dd></div>
      <div><dt>Budget used</dt><dd>{formatPaise(row.budgetUsedPaise)}</dd></div>
      <div><dt>Recorded costs</dt><dd>{formatPaise(row.recordedCostPaise)}</dd></div>
      <div><dt>Included overheads</dt><dd>{formatPaise(row.overheadPaise)}</dd></div>
      <div><dt>Over usable budget</dt><dd>{formatPaise(row.usableExcessPaise)}</dd></div>
      <div><dt>Over approved budget</dt><dd>{formatPaise(row.approvedExcessPaise)}</dd></div>
    </dl>
  </li>;
}

export function DashboardOverrunList({ report, canReadProjects }: { report: DashboardOverruns; canReadProjects: boolean }) {
  if (!report.verifiedProjectCount) return <p role="status" className="dashboard-support-note">
    {report.excludedProjectCount ? `Budget overruns unavailable. All ${report.excludedProjectCount} projects need reconciliation.` : "No projects to check for budget overruns."}
  </p>;
  return <section className="dashboard-budget-overruns" aria-label="Current project overruns">
    <h4>Projects over budget <strong>{report.overBudgetCount}</strong></h4>
    <Coverage {...report} />
    <dl>
      <div><dt>Above usable budget</dt><dd>{formatPaise(report.usableExcessPaise)}</dd></div>
      <div><dt>Above approved budget ({report.overApprovedCount})</dt><dd>{formatPaise(report.approvedExcessPaise)}</dd></div>
    </dl>
    {report.overBudgetCount > 0 && <details>
      <summary tabIndex={0}>{report.projects.length < report.overBudgetCount ? `View largest ${report.projects.length} overruns` : "View project breakdown"}</summary>
      <ol>{report.projects.map(row => <OverrunProject key={row.projectId} row={row} canReadProjects={canReadProjects} />)}</ol>
    </details>}
  </section>;
}
