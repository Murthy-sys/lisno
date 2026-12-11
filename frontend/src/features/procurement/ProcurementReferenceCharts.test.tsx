import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import type { ProcurementDashboardProject } from "../../../../shared/procurement/dashboard";
import type { DashboardChartTheme, DashboardEChartProps } from "../admin/dashboard/echarts/types";
import { ProcurementActivityChart, ProcurementPipelineChart, ProcurementStageChart, procurementActivityOption, procurementPipelineOption, procurementStageOption } from "./ProcurementReferenceCharts";

vi.mock("../admin/dashboard/echarts/DashboardEChart", () => ({ DashboardEChart: ({ interaction }: DashboardEChartProps) => <><p>Chart unavailable.</p>{interaction?.items.map(item => <button key={item.id} onClick={() => interaction.onActivate?.(item.id)}>Chart detail for {item.announcement}</button>)}</> }));
const theme = { text: "#123", mutedText: "#456", grid: "#ddd", track: "#eee", surface: "#fafafa" } as DashboardChartTheme;
const buckets = [
  { id: "estimation", label: "Estimation", projectIds: ["one"] },
  { id: "design_approval", label: "Design approval", projectIds: [] },
  { id: "initial_payment", label: "Initial client payment", projectIds: ["two", "three"] }
];
const projects = new Map(["one", "two", "three"].map(id => [id, { id, name: `Project ${id}`, canOpen: id !== "two" } as ProcurementDashboardProject]));
const series = (option: ReturnType<typeof procurementActivityOption>) => (option.series as Array<Record<string, unknown>>)[0]!;

describe("Procurement reference chart options", () => {
  it("uses the exact weekly counts in a monotone green filled curve with value callouts", () => {
    const option = procurementActivityOption(buckets, theme);
    expect(series(option)).toMatchObject({ type: "line", data: [1, 0, 2], smooth: true, smoothMonotone: "x", symbol: "circle", label: { show: true, rich: { value: { backgroundColor: "#1b5c2a" } } } });
    expect(series(option).areaStyle).toBeDefined();
    expect(option.animation).toBe(false);
  });
  it("uses named horizontal bars and does not manufacture a positive bar for zero", () => {
    const option = procurementPipelineOption(buckets, theme);
    expect(option.yAxis).toMatchObject({ type: "category", inverse: true, data: buckets.map(bucket => bucket.label) });
    expect(series(option)).toMatchObject({ type: "bar", label: { show: true, position: "right" } });
    expect((series(option).data as Array<{value: number}>).map(point => point.value)).toEqual([1, 0, 2]);
    expect(series(option)).not.toHaveProperty("barMinHeight");
  });
  it("renders the full stage population as a donut without nonzero empty wedges", () => {
    expect(series(procurementStageOption(buckets, theme))).toMatchObject({ type: "pie", radius: ["61%", "85%"], stillShowZeroSum: false });
    expect((series(procurementStageOption(buckets, theme)).data as Array<{value: number}>).map(point => point.value)).toEqual([1, 0, 2]);
  });
});

describe("Procurement reference chart interactions", () => {
  it("shows real stage counts and percentages and respects canOpen in details", async () => {
    render(<MemoryRouter><ProcurementStageChart buckets={buckets} projects={projects} total={3} /></MemoryRouter>);
    const legend = within(screen.getByRole("list", { name: "Stage distribution" }));
    expect(legend.getByRole("button", { name: "Estimation 1 33%" })).toBeVisible();
    await userEvent.click(legend.getByRole("button", { name: "Initial client payment 2 67%" }));
    expect(screen.getByText("Project two")).toBeVisible();
    expect(screen.queryByRole("link", { name: "Project two" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Project three" })).toHaveAttribute("href", "/procurement/projects/three");
  });
  it("keeps exact values and keyboard drilldown usable when the renderer fails", async () => {
    render(<MemoryRouter><ProcurementActivityChart buckets={buckets} projects={projects} /></MemoryRouter>);
    expect(screen.getByText("Chart unavailable.")).toBeVisible();
    await userEvent.click(screen.getByText("Show values"));
    const values = within(screen.getByRole("list", { name: "Projects handled · last 28 days data" }));
    const button = values.getByRole("button", { name: "Estimation 1" });
    button.focus();
    await userEvent.keyboard("{Enter}");
    expect(button).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("link", { name: "Project one" })).toBeVisible();
  });
  it("shows zero bucket details without fake projects", async () => {
    render(<MemoryRouter><ProcurementPipelineChart buckets={buckets} projects={projects} /></MemoryRouter>);
    expect(within(screen.getByRole("list", { name: "Pipeline stages" })).getByText("Design approval")).toBeVisible();
    await userEvent.click(screen.getByRole("button", { name: "Chart detail for Design approval, 0 projects" }));
    expect(screen.getByText("No projects in this group.")).toBeVisible();
  });
  it("does not display an unreconciled donut", () => {
    render(<MemoryRouter><ProcurementStageChart buckets={buckets} projects={projects} total={8} /></MemoryRouter>);
    expect(screen.getByRole("status")).toHaveTextContent("counts do not reconcile");
    expect(screen.queryByRole("list", { name: "Stage distribution" })).not.toBeInTheDocument();
  });
});
