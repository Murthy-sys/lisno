import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ProcurementDashboard, ProcurementDashboardProject } from "../../../../shared/procurement/dashboard";
import { ApiError, apiClient } from "../../api/client";
import { useAuth } from "../../auth/AuthProvider";
import type { DashboardEChartProps } from "../admin/dashboard/echarts/types";
import { authorizationFor } from "../../test/authFixtures";
import { ProcurementProjectsDashboard } from "./ProcurementProjectsDashboard";

vi.mock("../../auth/AuthProvider", () => ({ useAuth: vi.fn() }));
vi.mock("../admin/dashboard/echarts/DashboardEChart", () => ({
  DashboardEChart: ({ interaction }: DashboardEChartProps) => <>
    {interaction?.items.map(item => <button type="button" key={item.id} onClick={() => interaction.onActivate?.(item.id)}>
      Chart detail for {item.announcement}
    </button>)}
    <p>Chart unavailable.</p>
  </>
}));

const project = (number: number, canOpen = true): ProcurementDashboardProject => ({
  id: `project-${number}`, projectNumber: `PROJECT${number}`, name: `Example project ${number}`, status: "In progress", stageKey: "procurement_in_progress",
  latestActivityAt: number === 11 ? "2026-12-03T05:30:00.000Z" : null, canOpen
});

function dashboard(projects: ProcurementDashboardProject[] = []): ProcurementDashboard {
  return {
    summary: {totalProjects:projects.length, procurementReady:0, purchaseOrders:0, preProcurement:0, completed:0}, stageDistribution: projects.length ? [{stageKey:"procurement_in_progress",label:"In progress",projectIds:projects.map(p=>p.id)}] : [],
    serverNow: "2026-12-04T02:00:00.000Z", timezone: "Asia/Kolkata", projects, needsReviewProjectIds: [],
    weeks: [
      { startsOn: "2026-11-07", endsOn: "2026-11-13", projectIds: [] },
      { startsOn: "2026-11-14", endsOn: "2026-11-20", projectIds: [] },
      { startsOn: "2026-11-21", endsOn: "2026-11-27", projectIds: [] },
      { startsOn: "2026-11-28", endsOn: "2026-12-04", projectIds: [] }
    ],
    pipeline: [
      { stage: "estimation", projectIds: [] }, { stage: "estimation_approval", projectIds: [] },
      { stage: "design_approval", projectIds: [] }, { stage: "initial_payment", projectIds: [] }
    ]
  };
}

function asBuyer(id: string, allowed = true) {
  vi.mocked(useAuth).mockReturnValue({
    user: { id, name: "Fixture buyer", email: "buyer@example.invalid", role: "procurement" },
    authorization: authorizationFor("procurement", allowed ? ["procurement.dashboard.read"] : [])
  } as ReturnType<typeof useAuth>);
}

function mount(id = "buyer-one", allowed = true) {
  asBuyer(id, allowed);
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const component = () => <QueryClientProvider client={queryClient}><MemoryRouter><ProcurementProjectsDashboard /></MemoryRouter></QueryClientProvider>;
  const view = render(component());
  return { queryClient, rerenderBuyer: (nextId: string) => {
    asBuyer(nextId);
    view.rerender(component());
  } };
}

afterEach(() => vi.restoreAllMocks());

describe("Procurement projects dashboard", () => {
  it.each([10, 11])("preserves all %i table rows and bounds scrolling only beyond ten projects", async count => {
    vi.spyOn(apiClient, "get").mockResolvedValue(dashboard(Array.from({ length: count }, (_, index) => project(index + 1))));
    mount();
    const region = await screen.findByRole("region", { name: "Procurement projects table" });
    const table = within(region).getByRole("table");
    expect(within(table).getAllByRole("row")).toHaveLength(count + 1);
    expect(within(table).getByRole("link", { name: `Example project ${count}` })).toHaveAttribute("href", `/procurement/projects/project-${count}`);
    expect(region.hasAttribute("data-bounded")).toBe(count > 10);
    expect(region).toHaveAttribute("tabindex", "0");
  });

  it("matches chart counts to project details and lets the HTML data controls work when charts fail", async () => {
    const data = dashboard([project(1), project(2, false), project(3)]);
    data.weeks[3]!.projectIds = ["project-1", "project-2"];
    data.pipeline[2]!.projectIds = ["project-2"];
    data.needsReviewProjectIds = ["project-3"];
    vi.spyOn(apiClient, "get").mockResolvedValue(data);
    mount();
    const user = userEvent.setup();
    const history = within(await screen.findByRole("region", { name: /Projects handled/ }));
    expect(history.getByText("Chart unavailable.")).toBeVisible();
    await user.click(history.getByText("Show values"));
    const dates = within(history.getByRole("list", { name: /Projects handled.*data/ }));
    const finalWeek = dates.getByRole("button", { name: /28 Nov.*4 Dec.*2/ });
    finalWeek.focus();
    await user.keyboard("{Enter}");
    expect(finalWeek).toHaveAttribute("aria-expanded", "true");
    expect(history.getByRole("link", { name: "Example project 1" })).toBeVisible();
    expect(history.getByText("Example project 2")).toBeVisible();
    expect(history.queryByRole("link", { name: "Example project 2" })).not.toBeInTheDocument();
    expect(history.queryByText("Example project 3")).not.toBeInTheDocument();

    const pipeline = within(screen.getByRole("region", { name: "Upcoming projects" }));
    await user.click(pipeline.getByRole("button", { name: "Chart detail for Design approval, 1 projects" }));
    expect(pipeline.getByRole("heading", { name: "Design approval" })).toBeVisible();
    expect(pipeline.getByText("Example project 2")).toBeVisible();
    await user.click(pipeline.getByText("Show values"));
    await user.click(within(pipeline.getByRole("list", { name: "Upcoming projects data" })).getByRole("button", { name: "Initial client payment 0" }));
    expect(pipeline.getByText("No projects in this group.")).toBeVisible();
  });

  it("isolates projects and the selected breakdown when the active buyer changes", async () => {
    const first = dashboard([project(1)]);
    first.pipeline[0]!.projectIds = ["project-1"];
    const get = vi.spyOn(apiClient, "get").mockResolvedValueOnce(first).mockResolvedValueOnce(dashboard([project(2)]));
    const { rerenderBuyer, queryClient } = mount();
    const user = userEvent.setup();
    const firstPipeline = within(await screen.findByRole("region", { name: "Upcoming projects" }));
    await user.click(firstPipeline.getByText("Show values"));
    await user.click(within(firstPipeline.getByRole("list", { name: "Upcoming projects data" })).getByRole("button", { name: "Estimation 1" }));
    expect(firstPipeline.getByRole("link", { name: "Example project 1" })).toBeVisible();
    rerenderBuyer("buyer-two");
    expect(screen.queryAllByRole("link", { name: "Example project 1" })).toHaveLength(0);
    expect(await screen.findByRole("link", { name: "Example project 2" })).toBeVisible();
    expect(screen.queryByRole("heading", {name:"Estimation"})).not.toBeInTheDocument();
    expect(get).toHaveBeenCalledTimes(2);
    expect(queryClient.getQueryData(["procurement", "dashboard", "buyer-one", "procurement"])).toEqual(first);
    expect(queryClient.getQueryData(["procurement", "dashboard", "buyer-two", "procurement"])).toEqual(dashboard([project(2)]));
  });

  it("filters and sorts real project rows without changing portfolio summaries", async () => {
    const first = {...project(1), name:"Zulu", stageKey:"procurement_ready" as const, status:"Procurement ready"};
    const second = {...project(2, false), name:"Alpha", stageKey:"completed" as const, status:"Completed"};
    const data = dashboard([first, second]);
    data.summary = {totalProjects:2,procurementReady:1,purchaseOrders:0,preProcurement:0,completed:1};
    data.stageDistribution = [{stageKey:"procurement_ready", label:"Procurement ready", projectIds:[first.id]}, {stageKey:"completed", label:"Completed",projectIds:[second.id]}];
    vi.spyOn(apiClient,"get").mockResolvedValue(data); mount();
    const user=userEvent.setup();
    const table=within(await screen.findByRole("region",{name:"Procurement projects table"}));
    expect(table.getAllByRole("row")[1]).toHaveTextContent("Alpha");
    await user.click(table.getByRole("button",{name:/Project/}));
    expect(table.getAllByRole("row")[1]).toHaveTextContent("Zulu");
    await user.selectOptions(screen.getByRole("combobox",{name:"Filter by stage"}),"completed");
    expect(table.queryByText("Zulu")).not.toBeInTheDocument();
    expect(table.queryByRole("link")).not.toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("1 of 2 projects");
    await user.type(screen.getByRole("searchbox",{name:"Search projects"}),"missing");
    expect(screen.getByText("No projects match these filters.")).toBeVisible();
    await user.clear(screen.getByRole("searchbox",{name:"Search projects"}));
    await user.selectOptions(screen.getByRole("combobox",{name:"Filter by stage"}),"all");
    await user.type(screen.getByRole("searchbox",{name:"Search projects"}),"PROJECT1");
    expect(table.getByRole("link",{name:"View Zulu"})).toHaveAttribute("href","/procurement/projects/project-1");
  });

  it("skips dashboard reads without permission and suppresses charts on denied responses", async () => {
    const get = vi.spyOn(apiClient, "get").mockRejectedValue(new ApiError(403, "FORBIDDEN", "Permission expired"));
    const { rerenderBuyer } = mount("buyer-one", false);
    const denied = "You do not have permission to view the Procurement dashboard.";
    expect(screen.getByText(denied)).toBeVisible();
    expect(get).not.toHaveBeenCalled();
    rerenderBuyer("buyer-two");
    expect(await screen.findByText(denied)).toBeVisible();
    expect(screen.queryByRole("region", { name: "Upcoming projects" })).not.toBeInTheDocument();
  });

  it("keeps errors separate from true zeroes and retries into an empty dashboard", async () => {
    const get = vi.spyOn(apiClient, "get").mockRejectedValueOnce(new Error("Offline")).mockResolvedValueOnce(dashboard());
    mount();
    expect(await screen.findByText("The Procurement dashboard could not be loaded.")).toBeVisible();
    expect(screen.queryByRole("region", { name: "Upcoming projects" })).not.toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole("button", { name: "Retry dashboard" }));
    expect(await screen.findByText("No projects in your Procurement workspace yet.")).toBeVisible();
    const pipeline = within(screen.getByRole("region", { name: "Upcoming projects" }));
    await userEvent.setup().click(pipeline.getByText("Show values"));
    expect(pipeline.getByRole("button", { name: "Estimation 0" })).toBeVisible();
    expect(get).toHaveBeenCalledTimes(2);
  });
});
