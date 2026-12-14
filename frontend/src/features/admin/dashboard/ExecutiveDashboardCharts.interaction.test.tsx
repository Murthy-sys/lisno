import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PeriodActivityComparisonChart, ProjectActivityChart, ProjectStatusChart, RecordedCostActivityChart } from "./ExecutiveDashboardCharts";
import { superAdminDashboardOverviewFixture } from "./dashboardFixtures";
import type { DashboardEChartProps } from "./echarts/types";

const { charts } = vi.hoisted(() => ({ charts: new Map<string, DashboardEChartProps>() }));
vi.mock("./echarts/DashboardEChart", () => ({ DashboardEChart: (props: DashboardEChartProps) => {
  charts.set(props.chartId, props);
  return <div role="img" aria-label={props.description} />;
} }));

describe("visual dashboard chart controls", () => {
  beforeEach(() => charts.clear());

  it("maps both grouped series to the real event target and provides keyboard DOM actions", async () => {
    const user = userEvent.setup();
    const onActivate = vi.fn();
    render(<PeriodActivityComparisonChart data={superAdminDashboardOverviewFixture} onActivate={onActivate} />);
    const interaction = charts.get("dashboard-period-activity")!.interaction!;
    expect(new Set(interaction.items.map((item) => item.id)).size).toBe(interaction.items.length);
    act(() => interaction.onActivate!("previous-period-projects_created"));
    expect(onActivate).toHaveBeenLastCalledWith("projects_created");
    const button = screen.getByRole("button", { name: "Estimates approved" });
    expect(button.id).toBe("dashboard-comparison-estimates_approved");
    await user.click(button);
    expect(onActivate).toHaveBeenLastCalledWith("estimates_approved");
  });

  it("selects exact dated activity locally without opening a detail filter", () => {
    render(<ProjectActivityChart data={superAdminDashboardOverviewFixture} />);
    const interaction = charts.get("dashboard-project-activity")!.interaction!;
    act(() => interaction.onActivate!("created-2026-08-30"));
    expect(screen.getByRole("status")).toHaveTextContent("30 Aug 2026");
    expect(screen.getByRole("status")).toHaveTextContent("Projects created: 1");
    expect(screen.getByRole("status")).toHaveTextContent("Projects completed: 0");
  });

  it("shows only observed ledger entries and leaves missing UTC expense dates unpriced", async () => {
    const user = userEvent.setup();
    const data = superAdminDashboardOverviewFixture;
    const trends = [
      { ...data.trends[0], date: "2026-08-28", ledgerExpensesPostedPaise: 0 },
      { ...data.trends[0], date: "2026-08-30", ledgerExpensesPostedPaise: 123_456 }
    ];
    render(<RecordedCostActivityChart compact data={{ ...data, trends }} />);
    const chart = charts.get("dashboard-recorded-cost-activity")!;
    expect(chart.height).toBe(130);
    expect(chart.interaction!.items.map((item) => item.id)).toEqual(["2026-08-28", "2026-08-30"]);
    expect(screen.queryByText("Selected-period total")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Show values" }));
    expect(screen.getByRole("row", { name: /2026-08-28.*₹0.00/ })).toBeVisible();
    expect(screen.getByRole("row", { name: /2026-08-29.*Not available/ })).toBeVisible();
    expect(screen.getByRole("row", { name: /2026-08-30.*₹1,234.56/ })).toBeVisible();
  });

  it("offers named lifecycle actions tied to stable status IDs", async () => {
    const user = userEvent.setup();
    const onActivate = vi.fn();
    render(<ProjectStatusChart data={superAdminDashboardOverviewFixture} onActivate={onActivate} />);
    const button = screen.getByRole("button", { name: "View on hold projects" });
    expect(button.id).toBe("dashboard-lifecycle-on_hold");
    await user.click(button);
    expect(onActivate).toHaveBeenLastCalledWith("on_hold");
  });
});
