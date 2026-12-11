import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { StageDistributionChart } from "./DashboardReferenceCharts";
import { superAdminDashboardOverviewFixture } from "./dashboardFixtures";
import { overviewStageColor } from "./dashboardOverviewPalette";

describe("reference stage presentation", () => {
  it.each([
    ["planning", "planning"], ["active", "active"], ["on_hold", "onHold"], ["completed", "completed"]
  ] as const)("keeps %s segment and legend colors aligned when other stages are zero", (stage, field) => {
    const data = structuredClone(superAdminDashboardOverviewFixture);
    Object.assign(data.projects, { total: 4, planning: 0, active: 0, onHold: 0, completed: 0, [field]: 4 });
    const { container } = render(<StageDistributionChart data={data} />);
    const segment = container.querySelector(`[data-stage="${stage}"].dashboard-stage-segment`)!;
    const legend = container.querySelector(`.dashboard-stage-legend [data-stage="${stage}"] > span`)!;
    expect(segment).toHaveStyle({ background: overviewStageColor(stage), width: "100%" });
    expect(legend).toHaveStyle({ background: overviewStageColor(stage) });
    expect(segment).toHaveTextContent("100%");
    expect(container.querySelectorAll(".dashboard-stage-segment")).toHaveLength(1);
    expect(screen.getByRole("heading", { name: "Project distribution by stage" })).toBeVisible();
  });
});
