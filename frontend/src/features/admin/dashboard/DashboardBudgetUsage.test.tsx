import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { DashboardBudgetHistoryChart, DashboardOverrunList, budgetHistoryDataset } from "./DashboardBudgetUsage";
import { createDashboardDataChartOption } from "./DashboardDataChart";
import { superAdminDashboardOverviewFixture as data } from "./dashboardFixtures";
import type { DashboardChartTheme } from "./echarts/types";
import type { DashboardBudgetHistory, DashboardOverruns } from "./superAdminDashboardApi";

vi.mock("./echarts/DashboardEChart", () => ({ DashboardEChart: () => <div role="img" aria-label="Usage chart" /> }));
const theme = { series: ["green", "teal"], status: {}, text: "black", mutedText: "grey", grid: "grey", surface: "ivory" } as unknown as DashboardChartTheme;

const history: DashboardBudgetHistory = {
  verifiedProjectCount: 2, excludedProjectCount: 1,
  opening: { date: "2026-07-31", budgetUsedPaise: 7_500_000, vendorPaymentsPaise: 0 },
  days: [
    { date: "2026-08-01", budgetUsedPaise: 9_000_000, vendorPaymentsPaise: 0 },
    { date: "2026-08-03", budgetUsedPaise: null, vendorPaymentsPaise: 2_000_000 },
    { date: "2026-08-30", budgetUsedPaise: 10_500_000, vendorPaymentsPaise: 2_000_000 }
  ]
};
const report: DashboardOverruns = {
  verifiedProjectCount: 2, excludedProjectCount: 1, overApprovedCount: 1, overBudgetCount: 2,
  usableExcessPaise: 2_600_000, approvedExcessPaise: 500_000,
  projects: [
    { projectId: "one/1", projectName: "North", approvedSubtotalPaise: 10_000_000, costBudgetPaise: 8_000_000,
      budgetUsedPaise: 10_500_000, recordedCostPaise: 10_100_000, overheadPaise: 500_000, usableExcessPaise: 2_500_000, approvedExcessPaise: 500_000 },
    { projectId: "two", projectName: "South", approvedSubtotalPaise: 1_000_000, costBudgetPaise: 800_000,
      budgetUsedPaise: 900_000, recordedCostPaise: 300_000, overheadPaise: 0, usableExcessPaise: 100_000, approvedExcessPaise: 0 }
  ]
};

describe("Super Admin budget usage", () => {
  it("draws two smooth unstepped lines on one rupee axis and leaves gaps for unknown dates", () => {
    const dataset = budgetHistoryDataset(data, history);
    expect(dataset.rows).toHaveLength(30);
    expect(dataset.rows[1].values).toEqual([null, null]);
    expect(dataset.rows[2].values).toEqual([null, 2_000_000]);
    const option = createDashboardDataChartOption(dataset, theme, "overview");
    const lines = Array.isArray(option.series) ? option.series.slice(0, 2) : [];
    expect(lines).toMatchObject([
      { type: "line", smooth: 0.4, connectNulls: false, lineStyle: { color: "#50751B" } },
      { type: "line", smooth: 0.4, connectNulls: false, lineStyle: { color: "#E9AF00", type: "dashed" } }
    ]);
    expect(option.series).not.toContainEqual(expect.objectContaining({ step: "end" }));
    expect(option.yAxis).toMatchObject({ type: "value", min: 0 });
  });

  it("keeps the ordered series legend and keyboard toggle in the responsive chart frame", async () => {
    const user = userEvent.setup();
    render(<DashboardBudgetHistoryChart data={data} history={history} periodExpenses={200_000} />);
    const chart = screen.getByRole("figure", { name: "Budget usage over time" });
    expect(chart.closest(".dashboard-budget-history")).toBeTruthy();
    const legend = within(chart).getByRole("list");
    expect(within(legend).getAllByRole("listitem").map(item => item.textContent))
      .toEqual(["Budget used", "Actual vendor payments"]);
    const button = within(chart).getByRole("button", { name: "Show values" });
    await user.tab();
    expect(button).toHaveFocus();
    await user.keyboard("{Enter}");
    expect(button).toHaveAttribute("aria-expanded", "true");
    await user.keyboard(" ");
    expect(button).toHaveAttribute("aria-expanded", "false");
  });

  it("renders separate balances and recorded expenses and provides exact dated values", async () => {
    render(<DashboardBudgetHistoryChart data={data} history={history} periodExpenses={200_000} />);
    const balances = screen.getByRole("table", { name: "Opening and closing balances" });
    expect(balances).toHaveTextContent("₹75,000.00");
    expect(balances).toHaveTextContent("₹1,05,000.00");
    expect(screen.getByText(/Recorded expenses during/)).toHaveTextContent("₹2,000.00");
    expect(screen.getByText(/Gaps mark dates/, { selector: "figcaption" })).toBeVisible();
    await userEvent.setup().click(screen.getByRole("button", { name: "Show values" }));
    expect(screen.getByRole("row", { name: /2026-08-01/ })).toHaveTextContent("₹90,000.00₹0.00");
    expect(screen.getByRole("row", { name: /2026-08-03/ })).toHaveTextContent("Not available₹20,000.00");
  });

  it("lists incurred and committed excesses with authorized links and partial coverage", async () => {
    const user = userEvent.setup();
    const view = render(<MemoryRouter><DashboardOverrunList report={report} canReadProjects /></MemoryRouter>);
    expect(screen.getByText(/Includes 2 of 3/)).toBeVisible();
    expect(screen.getByText("₹26,000.00")).toBeVisible();
    const toggle = screen.getByText("View project breakdown");
    await user.tab();
    expect(toggle).toHaveFocus();
    await user.click(toggle);
    const list = within(screen.getByRole("list"));
    expect(list.getByRole("link", { name: "North" })).toHaveAttribute("href", "/admin/projects/one%2F1");
    expect(list.getByText(/Recorded costs exceed the full/)).toBeVisible();
    expect(list.getByText(/Outstanding commitments push/)).toBeVisible();
    expect(list.getAllByText("Included overheads")).toHaveLength(2);
    view.rerender(<MemoryRouter><DashboardOverrunList report={report} canReadProjects={false} /></MemoryRouter>);
    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.getByText("North")).toBeVisible();
  });

  it("distinguishes unavailable coverage from a verified zero", () => {
    const view = render(<DashboardOverrunList report={{ ...report, verifiedProjectCount: 0 }} canReadProjects={false} />);
    expect(screen.getByRole("status")).toHaveTextContent(/unavailable/);
    expect(screen.queryByText("North")).toBeNull();
    view.rerender(<DashboardOverrunList report={{ ...report, overBudgetCount: 0, overApprovedCount: 0,
      projects: [], approvedExcessPaise: 0, usableExcessPaise: 0 }} canReadProjects={false} />);
    expect(screen.getAllByText("₹0.00")).toHaveLength(2);
    expect(screen.queryByText("View project breakdown")).toBeNull();
  });
});
