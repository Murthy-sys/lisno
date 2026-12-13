import type { ReactNode } from "react";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useAuth } from "../../../auth/AuthProvider";
import { authorizationFor } from "../../../test/authFixtures";
import { DashboardOverview, getDashboardPendingActions } from "./DashboardOverview";
import { superAdminDashboardOverviewFixture, superAdminDashboardProjectsPageFixture } from "./dashboardFixtures";
import type { DashboardDetailTarget, DashboardPriorityQuery, DashboardVendorQuery } from "./dashboardViewModel";
import type { SuperAdminDashboardOverview } from "./superAdminDashboardApi";

vi.mock("../../../auth/AuthProvider", () => ({ useAuth: vi.fn() }));
vi.mock("./ExecutiveDashboardCharts", () => ({
  RecordedCostActivityChart: () => <h3>Recorded expenses over time</h3>,
  ProjectActivityChart: () => <h3>Project activity trend</h3>,
  PeriodActivityComparisonChart: ({ onActivate }: { onActivate: (id: string) => void }) => <><h3>Period activity comparison</h3><button onClick={() => onActivate("design_plans_approved")}>Inspect design approvals</button></>,
  ProjectStatusChart: ({ onActivate }: { onActivate: (id: string) => void }) => <><h3>Projects by current stage</h3><button onClick={() => onActivate("active")}>View active projects</button></>
}));
vi.mock("./DashboardDataChart", () => ({ DashboardDataChart: ({ dataset, onActivate }: { dataset: { title: string; rows: { id: string; label: string }[] }; onActivate?: (id: string) => void }) => <><h3>{dataset.title}</h3>{onActivate ? dataset.rows.map((row) => <button key={row.id} onClick={() => onActivate(row.id)}>Inspect {row.label}</button>) : null}</> }));
vi.mock("./DashboardActivityHeatmap", () => ({ DashboardActivityHeatmap: () => <h3>Project activity heatmap</h3> }));

beforeEach(() => vi.mocked(useAuth).mockReturnValue({ user: { id: "super-admin-one", role: "super_admin" }, authorization: authorizationFor("super_admin", []) } as ReturnType<typeof useAuth>));
afterEach(() => { cleanup(); vi.clearAllMocks(); });

function renderOverview({ data = structuredClone(superAdminDashboardOverviewFixture), priorityProjects, vendorRequestCount, onOpenDetail, paymentSummary }: {
  data?: SuperAdminDashboardOverview; priorityProjects?: Partial<DashboardPriorityQuery>; vendorRequestCount?: DashboardVendorQuery;
  onOpenDetail?: (target: DashboardDetailTarget, origin: string) => void; paymentSummary?: ReactNode;
} = {}) {
  return render(<MemoryRouter><DashboardOverview data={data} showComparison={false} priorityProjects={{ data: structuredClone(superAdminDashboardProjectsPageFixture), isPending: false, isFetching: false, isError: false, refetch: vi.fn(), ...priorityProjects }} vendorRequestCount={vendorRequestCount} onOpenDetail={onOpenDetail} paymentSummary={paymentSummary} /></MemoryRouter>);
}

describe("Visual dashboard overview", () => {
  it("links planning and budget snapshots without inventing daily observations", () => {
    const data = structuredClone(superAdminDashboardOverviewFixture);
    data.finance.costBudgetPaise = 128_000_000;
    renderOverview({ data });
    const band = within(screen.getByRole("region", { name: "Organization headline metrics" }));
    const budget = band.getByRole("link", { name: "Cost budget: ₹12,80,000.00. View finance" });
    expect(budget).toHaveTextContent("₹12.8L");
    expect(budget.getAttribute("href")).toContain("tab=finance");
    expect(band.getByRole("link", { name: /In planning/ }).getAttribute("href")).toContain("projectStatus=planning");
    expect(band.getAllByText("History")).toHaveLength(3);
    expect(screen.getByLabelText("Live overdue projects history")).toBeVisible();
    expect(screen.getByLabelText("Projects on hold history")).toBeVisible();
  });

  it("withholds execution bars when the priority page flags unreliable progress", () => {
    const page = structuredClone(superAdminDashboardProjectsPageFixture);
    page.dataQuality = { status: "partial", totalIssueCount: 1, issues: [], unavailableMetricKeys: ["execution.weightedProgress"] };
    renderOverview({ priorityProjects: { data: page } });
    const table = within(screen.getByRole("table", { name: "Priority projects ordered by risk" }));
    expect(table.queryByRole("progressbar")).toBeNull();
    expect(table.getAllByText("Not available")).toHaveLength(2);
  });

  it("shows five authoritative headlines and all main panels without a hidden portfolio disclosure", () => {
    renderOverview();
    const metrics = screen.getByRole("region", { name: "Organization headline metrics" });
    expect(within(metrics).getAllByRole("article")).toHaveLength(5);
    for (const label of ["Total projects", "In planning", "Projects active", "Projects completed", "Cost budget"]) expect(within(metrics).getByText(label)).toBeVisible();
    expect(within(metrics).getByRole("link", { name: "Total projects: 2. View projects" })).toBeVisible();
    expect(within(metrics).getByRole("link", { name: "Projects active: 1. View projects" })).toHaveAttribute("href", "/admin/dashboard?tab=projects&periodDays=30&comparison=off&projectStatus=active");
    expect(within(metrics).getAllByText("History building")).toHaveLength(3);
    for (const name of ["Project activity trend", "Projects by current stage", "Period activity comparison", "Financial overview", "Module approvals", "Workforce summary", "Project activity heatmap", "Priority projects", "Operational actions"]) expect(screen.getByRole("heading", { name })).toBeVisible();
    expect(screen.queryByText("More portfolio context")).not.toBeInTheDocument();
    expect(screen.queryByText(/Procurement progress|Execution progress/)).not.toBeInTheDocument();
    expect(screen.getByRole("progressbar", { name: "North Residence execution" })).toHaveAttribute("value", "5000");
    expect(screen.getByRole("progressbar", { name: "Lake Apartment execution" })).toHaveAttribute("value", "10000");
    expect(screen.getByRole("table", { name: "Priority projects ordered by risk" })).toBeVisible();
  });

  it("keeps native module and role drilldowns scoped by stable IDs, period and comparison setting", () => {
    renderOverview();
    const modules = screen.getByRole("region", { name: "Module approvals" });
    const design = within(modules).getByRole("link", { name: /Design approval/ });
    expect(design).toHaveAttribute("href", "/admin/dashboard?tab=design&periodDays=30&comparison=off");
    expect(design).toHaveAttribute("id", "dashboard-module-design");
    expect(design).toHaveAttribute("data-dashboard-origin", "dashboard-module-design");
    const role = screen.getByRole("link", { name: /Electrician/ });
    expect(role).toHaveAttribute("href", "/admin/dashboard?tab=workforce&periodDays=30&comparison=off&role=worker_electrician");
    expect(role).toHaveAttribute("id", "dashboard-workforce-worker_electrician");
    const overdue = within(screen.getByRole("region", { name: "Operational actions" })).getByRole("link", { name: /Live overdue projects/ });
    expect(overdue).toHaveAttribute("href", "/admin/dashboard?tab=risk&periodDays=30&comparison=off&riskFactor=schedule&sort=deadline_asc");
    expect(overdue).toHaveTextContent("Open schedule-risk records");
  });

  it("opens chart details using supported filters and stable return origins", async () => {
    const onOpenDetail = vi.fn();
    renderOverview({ onOpenDetail });
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Inspect Active" }));
    expect(onOpenDetail).toHaveBeenLastCalledWith({ tab: "projects", projectStatus: "active" }, "dashboard-lifecycle-active");
    await user.click(screen.getByRole("button", { name: "Inspect Design plans approved" }));
    expect(onOpenDetail).toHaveBeenLastCalledWith({ tab: "design", moduleStatus: "approved" }, "dashboard-comparison-design_plans_approved");
  });

  it("keeps priority failures and unauthorized action destinations independent", () => {
    renderOverview({ priorityProjects: { data: undefined, isError: true }, vendorRequestCount: { data: 19, isPending: false, isFetching: false, isError: false, refetch: vi.fn() } });
    expect(screen.getByRole("region", { name: "Organization headline metrics" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Retry priority projects" })).toBeVisible();
    expect(screen.queryByRole("link", { name: /Pending Client responses/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Pending design responses/ })).not.toBeInTheDocument();
    expect(screen.getByText("Pending Client responses").closest("li")).toHaveTextContent("1");
    expect(screen.queryByText("Vendor classification requests")).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "North Residence" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Client directory" })).not.toBeInTheDocument();
  });

  it("preserves authorized Client, design, vendor, directory and project destinations and the payment slot", () => {
    vi.mocked(useAuth).mockReturnValue({ user: { id: "super-admin-one", role: "super_admin" }, authorization: authorizationFor("super_admin", ["projects.read", "identity.users.read", "estimation.client_response_tasks.read", "design.plan_response_tasks.read", "ai_estimator_knowledge.configuration.read"]) } as ReturnType<typeof useAuth>);
    renderOverview({ vendorRequestCount: { data: 19, isPending: false, isFetching: false, isError: false, refetch: vi.fn() }, paymentSummary: <a href="/admin/dashboard?tab=finance&section=payments">Awaiting initial payment confirmation: 2</a> });
    expect(screen.getByLabelText("19 pending vendor classification requests")).toHaveTextContent("19");
    expect(screen.getByRole("link", { name: "Vendor classification requests" })).toHaveAttribute("href", "/admin/configuration/estimation?basketRequests=pending");
    expect(screen.getByRole("link", { name: /Pending Client responses/ })).toHaveAttribute("href", "/admin/client-responses");
    expect(screen.getByRole("link", { name: /Pending design responses/ })).toHaveAttribute("href", "/admin/design-approvals");
    expect(screen.getByRole("link", { name: "Client directory" })).toHaveAttribute("href", "/admin/users");
    expect(screen.getByRole("link", { name: "North Residence" })).toHaveAttribute("href", "/admin/projects/project-risk");
    expect(screen.getByRole("link", { name: /Awaiting initial payment confirmation/ })).toBeVisible();
  });

  it("hides unavailable queue counts while retaining zero counts and truthful raw CSV mapping", () => {
    const data = structuredClone(superAdminDashboardOverviewFixture);
    data.execution.overdue = 0;
    data.dataQuality = { status: "partial", totalIssueCount: 1, unavailableMetricKeys: ["governance.failedClientDeliveries"], issues: [{ code: "module_aggregate_unavailable", metricKey: "governance.failedClientDeliveries", message: "Delivery source is unavailable.", entityType: null, entityId: null }] };
    renderOverview({ data });
    expect(screen.queryByText("Failed Client deliveries")).not.toBeInTheDocument();
    expect(screen.queryByText(/Delivery source is unavailable/)).not.toBeInTheDocument();
    const empty = screen.getByText("Overdue execution tasks").closest("li")!;
    expect(empty).toHaveTextContent("0");
    expect(empty).toHaveTextContent("No current items");
    expect(getDashboardPendingActions(data, { canReadClientResponses: false, showComparison: false }).find((row) => row.label === "Failed Client deliveries")).toMatchObject({ value: "Not available", status: "Unavailable", href: null });
  });

  it("shows budget history and current overruns independently of legacy ledger availability", () => {
    const data = structuredClone(superAdminDashboardOverviewFixture);
    const point = { date: "2026-08-01", budgetUsedPaise: 80_000, vendorPaymentsPaise: 0 };
    data.finance.budgetHistory = { verifiedProjectCount: 1, excludedProjectCount: 0, opening: point, days: [point] };
    data.finance.overruns = { verifiedProjectCount: 1, excludedProjectCount: 0, overBudgetCount: 0, overApprovedCount: 0,
      usableExcessPaise: 0, approvedExcessPaise: 0, projects: [] };
    data.dataQuality.unavailableMetricKeys.push("finance.recordedCostPaise", "finance.costBudgetPaise");
    const view = renderOverview({ data });
    expect(screen.getByText("Budget usage over time")).toBeVisible();
    expect(screen.queryByText("Recorded expenses over time")).toBeNull();
    expect(screen.getByRole("region", { name: "Current project overruns" })).toBeVisible();
    view.unmount();
    data.dataQuality.unavailableMetricKeys.push("finance.budgetHistory", "finance.overruns");
    renderOverview({ data });
    expect(screen.getByText("Budget history unavailable.")).toBeVisible();
    expect(screen.getByText("Project overruns unavailable.")).toBeVisible();
    expect(screen.queryByText("Budget usage over time")).toBeNull();
    expect(screen.queryByRole("region", { name: "Current project overruns" })).toBeNull();
  });

  it("keeps explicit budget read failures visible without displaying stale totals", () => {
    const data = structuredClone(superAdminDashboardOverviewFixture);
    data.dataQuality.unavailableMetricKeys.push("finance", "finance.budgetHistory", "finance.overruns", "trends", "comparison");
    renderOverview({ data });
    const panel = within(screen.getByRole("region", { name: "Financial overview" }));
    expect(panel.getByText("Budget history unavailable.")).toBeVisible();
    expect(panel.getByText("Project overruns unavailable.")).toBeVisible();
    expect(panel.queryByText(/Totals cover all projects/)).toBeNull();
  });

  it("keeps cumulative assignment usage separate from the selected-period expense chart", () => {
    const data = structuredClone(superAdminDashboardOverviewFixture);
    data.finance.commitmentBudget = { status: "ready", reasonCodes: [], unresolvedProjectCount: 0, overBudgetProjectCount: 1,
      approvedVendorNetPaise: 2_200_000, outstandingVendorCommitmentPaise: 1_000_000,
      budgetUsedPaise: 3_800_000, availableBudgetPaise: 4_200_000 };
    const view = renderOverview({ data });
    const panel = within(screen.getByRole("region", { name: "Financial overview" }));
    expect(panel.getByText("Budget used").closest("div")).toHaveTextContent("₹38,000.00");
    expect(panel.getByText("Remaining usable budget").closest("div")).toHaveTextContent("₹42,000.00");
    expect(panel.getByText("Recorded expenses").closest("div")).toHaveTextContent("₹28,000.00");
    view.unmount();

    data.dataQuality.unavailableMetricKeys.push("finance.costBudgetPaise", "finance.recordedCostPaise");
    data.finance.commitmentBudget = { status: "needs_reconciliation", reasonCodes: ["invalid_order_source"],
      unresolvedProjectCount: 1, overBudgetProjectCount: null, approvedVendorNetPaise: 500_000,
      outstandingVendorCommitmentPaise: 400_000, budgetUsedPaise: 700_000, availableBudgetPaise: 1_500_000 };
    renderOverview({ data });
    expect(screen.getByText("Budget used (verified subtotal)").closest("div")).toHaveTextContent("₹7,000.00");
    expect(screen.getByText("Remaining usable budget (verified subtotal)").closest("div")).toHaveTextContent("₹15,000.00");
    expect(screen.getByText(/1 project excluded pending reconciliation/)).toBeVisible();
  });

  it("separates cumulative project expenses from period activity and flags disputed vendor coverage", () => {
    const data = structuredClone(superAdminDashboardOverviewFixture);
    const view = renderOverview({ data });
    const panel = within(screen.getByRole("region", { name: "Financial overview" }));
    expect(panel.getByText("Recorded expenses").closest("div")).toHaveTextContent("₹28,000.00");
    expect(panel.getByText(/Totals cover all projects to date/)).toBeVisible();
    view.unmount();

    data.dataQuality = { status: "partial", totalIssueCount: 1, issues: [], unavailableMetricKeys: [
      "finance.vendorExpenses", "finance.procurementCostPaise", "finance.recordedCostPaise", "finance.remainingBudgetPaise"
    ] };
    renderOverview({ data });
    const partial = within(screen.getByRole("region", { name: "Financial overview" }));
    expect(partial.getByText(/Vendor payments need reconciliation/)).toBeVisible();
    expect(partial.queryByText("₹28,000.00")).toBeNull();
    expect(partial.queryByText("₹52,000.00")).toBeNull();
    expect(partial.getByText("₹80,000.00")).toBeVisible();
    expect(partial.getByText("₹3,000.00")).toBeVisible();
  });

  it("keeps signed finance values while omitting project progress, null ratios and unavailable relationships", () => {
    const data = structuredClone(superAdminDashboardOverviewFixture);
    data.finance.currentMarginBps = null;
    data.finance.remainingBudgetPaise = -12_500;
    data.design.approvalRate.rateBps = null;
    data.workforce.averageKpi.rateBps = null;
    data.procurement.averageProgress = { numerator: 0, denominator: 2, rateBps: 0 };
    data.clients!.relationshipsStatus = "unavailable";
    renderOverview({ data });
    expect(screen.queryByText("Current margin")).not.toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Financial overview" })).toHaveTextContent("Overspent-₹125.00");
    const modules = screen.getByRole("region", { name: "Module approvals" });
    expect(within(modules).queryByRole("link", { name: /Design approval/ })).not.toBeInTheDocument();
    expect(within(modules).queryByRole("link", { name: /Procurement progress|Execution progress/ })).not.toBeInTheDocument();
    expect(within(modules).getByRole("link", { name: /Estimation approvals/ })).toBeVisible();
    expect(screen.getByRole("region", { name: "Workforce summary" })).not.toHaveTextContent("Average calculated KPI");
    expect(screen.getByRole("region", { name: "Client accounts" })).not.toHaveTextContent("Linked to projects");
  });

  it("renders a workforce ring only when the complete role population reconciles", () => {
    const data = structuredClone(superAdminDashboardOverviewFixture);
    data.workforce.activeWorkers = 5;
    data.workforce.roleDistribution = [{ role: "worker_electrician", workerCount: 3 }, { role: "worker_civil", workerCount: 2 }];
    const view = renderOverview({ data });
    const total = screen.getByRole("link", { name: "5 Active workers" });
    expect(total.querySelector("svg")).not.toBeNull();
    view.unmount();
    data.workforce.activeWorkers = 6;
    renderOverview({ data });
    expect(screen.getByRole("link", { name: "6 Active workers" }).querySelector("svg")).toBeNull();
    expect(screen.getByRole("link", { name: /Electrician/ })).toHaveTextContent("3");
  });

  it("omits an unavailable workforce role without implying a complete distribution", () => {
    const data = structuredClone(superAdminDashboardOverviewFixture);
    data.workforce.activeWorkers = 5;
    data.workforce.roleDistribution = [{ role: "worker_electrician", workerCount: 3 }, { role: "worker_civil", workerCount: 2 }];
    data.dataQuality = { status: "partial", totalIssueCount: 1, unavailableMetricKeys: ["workforce.roleDistribution.worker_electrician"], issues: [] };
    renderOverview({ data });
    expect(screen.queryByRole("link", { name: /Electrician/ })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Civil Worker/ })).toHaveTextContent("2");
    expect(screen.getByRole("link", { name: "5 Active workers" }).querySelector("svg")).toBeNull();
  });

  it("omits unavailable summary panels without hiding independently verified priority records", () => {
    const data = structuredClone(superAdminDashboardOverviewFixture);
    data.dataQuality = { status: "partial", totalIssueCount: 12, unavailableMetricKeys: ["projects", "clients", "finance", "estimation", "design", "procurement", "execution", "workforce", "governance", "risk", "trends", "comparison"], issues: [] };
    renderOverview({ data });
    expect(within(screen.getByRole("region", { name: "Organization headline metrics" })).getAllByRole("link")).toHaveLength(5);
    expect(screen.getByRole("link", { name: "Total projects: Not available. View projects" })).toBeVisible();
    for (const name of ["Project activity trend", "Period activity comparison", "Financial overview", "Module approvals", "Workforce summary", "Project activity heatmap", "Operational actions"]) expect(screen.queryByRole("heading", { name })).not.toBeInTheDocument();
    expect(screen.getByRole("table", { name: "Priority projects ordered by risk" })).toBeVisible();
    expect(screen.getByText("North Residence")).toBeVisible();
  });

  it("keeps authorized vendor retry available when ordinary action counts are unavailable", async () => {
    vi.mocked(useAuth).mockReturnValue({ user: { id: "super-admin-one", role: "super_admin" }, authorization: authorizationFor("super_admin", ["ai_estimator_knowledge.configuration.read"]) } as ReturnType<typeof useAuth>);
    const data = structuredClone(superAdminDashboardOverviewFixture);
    data.dataQuality = { status: "partial", totalIssueCount: 5, unavailableMetricKeys: ["risk", "projects", "execution", "finance", "governance"], issues: [] };
    const retry = vi.fn();
    renderOverview({ data, vendorRequestCount: { data: undefined, isPending: false, isFetching: false, isError: true, refetch: retry } });
    const actions = screen.getByRole("region", { name: "Operational actions" });
    await userEvent.setup().click(within(actions).getByRole("button", { name: /Retry/ }));
    expect(retry).toHaveBeenCalledOnce();
    expect(within(actions).queryByText("Red-risk projects")).not.toBeInTheDocument();
  });

  it("has accessible non-nested native actions and chart alternatives", async () => {
    const { container } = renderOverview();
    expect((await axe.run(container, { rules: { "color-contrast": { enabled: false } } })).violations).toEqual([]);
    expect(container.querySelector("a a, a button")).toBeNull();
    const origins = [...container.querySelectorAll<HTMLElement>("[data-dashboard-origin]")].map((element) => element.id);
    expect(origins.every(Boolean)).toBe(true);
    expect(new Set(origins).size).toBe(origins.length);
  });
});
