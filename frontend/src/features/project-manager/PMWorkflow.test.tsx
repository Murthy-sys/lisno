import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { createMemoryRouter, MemoryRouter, RouterProvider, useLocation, useNavigate } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PM_STAGE_LABELS, type PMWorkflowView } from "../../../../shared/projects/managerWorkflow";
import { authorizationFor } from "../../test/authFixtures";
import { server } from "../../test/server";
import { LifecycleDraftGuard } from "../procurement/ProcurementMainLineContext";
import { PMWorkflow, stageDate } from "./PMWorkflow";
import { unrecordedWorkflow } from "./pmWorkflowFixtures";

vi.mock("../../auth/AuthProvider", () => ({ useAuth: () => ({ status: "authenticated", user: { id: "pm-one", role: "site_manager" }, authorization: authorizationFor("site_manager", ["pm.workspace.read", "pm.quality.manage"]) }) }));
vi.mock("./PMVendorPanel", () => ({ usePMOperationKey: () => () => "workflow-test-command-key", PMEvidenceLinks: () => null }));
const path = "/api/v1/projects/project-one/pm/workflow";
let current: PMWorkflowView;
let writes: unknown[];
function planned(): PMWorkflowView {
  const data = unrecordedWorkflow("project-one");
  const plan = { id: "plan-one", revision: 1, totalDays: 40, requestedStartDate: "2026-12-14", effectiveStartDate: "2026-12-14", calendar: data.calendar, createdAt: "2026-12-12T10:00:00Z", createdById: "pm-one", reason: "Approved first plan", sourceToken: "b".repeat(64), stages: [
    { key: "handover" as const, days: 2, percentage: 5, startDate: "2026-12-14", endDate: "2026-12-15" },
    { key: "mobilization" as const, days: 4, percentage: 10, startDate: "2026-12-16", endDate: "2026-12-21" },
    { key: "execution" as const, days: 32, percentage: 80, startDate: "2026-12-22", endDate: "2027-02-03" },
    { key: "quality" as const, days: 2, percentage: 5, startDate: "2027-02-04", endDate: "2027-02-05" }
  ] };
  return { ...data, availability: "available", version: 3, plan, originalPlan: plan, allowedActions: ["revise_schedule"], stages: data.stages.map(stage => ({ ...stage, progress: 0, plannedProgress: 0 })) };
}
function Location() { const location = useLocation(); return <output aria-label="Current location">{location.pathname}{location.search}</output>; }
function Shell() { return <LifecycleDraftGuard><PMWorkflow projectId="project-one" execution={<p>Existing execution and P1/P2/P3 controls</p>} quality={<p>Existing quality and snag records</p>} /><Location /></LifecycleDraftGuard>; }
function mount(initial = "/projects/project-one/execution?stage=execution") {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return { ...render(<QueryClientProvider client={client}><MemoryRouter initialEntries={[initial]}><Shell /></MemoryRouter></QueryClientProvider>), client };
}
beforeEach(() => {
  current = planned(); writes = [];
  server.use(http.get(path, () => HttpResponse.json({ data: current })), http.post(path, async ({ request }) => { writes.push(await request.json()); return HttpResponse.json({ data: current }); }));
});
describe("PM four-stage workflow shell", () => {
  it("renders all four stages and retains the existing operational execution and quality views", async () => {
    const user = userEvent.setup(); mount();
    const navigation = screen.getByRole("navigation", { name: "Project workflow stages" });
    expect(within(navigation).getAllByRole("button")).toHaveLength(4);
    for (const label of Object.values(PM_STAGE_LABELS)) expect(within(navigation).getByRole("button", { name: new RegExp(label) })).toBeVisible();
    expect(screen.getByText("Existing execution and P1/P2/P3 controls")).toBeVisible();
    expect(await screen.findByText("40 working days · plan revision 1")).toBeVisible();
    expect(screen.getByRole("progressbar", { name: `${PM_STAGE_LABELS.execution} actual progress` })).toHaveAttribute("value", "0");
    await user.click(within(navigation).getByRole("button", { name: /Quality Inspection & Sign-off/ }));
    expect(screen.getByText("Existing quality and snag records")).toBeVisible();
    expect(screen.queryByText("Existing execution and P1/P2/P3 controls")).not.toBeInTheDocument();
  });
  it.each(["version", "source", "calendar"] as const)("retains the schedule draft and blocks saving after a changed %s", async kind => {
    const user = userEvent.setup(); const { client } = mount();
    await user.click(await screen.findByRole("button", { name: "Revise stage plan" }));
    const days = screen.getByRole("spinbutton", { name: "Total working days" });
    await user.clear(days); await user.type(days, "45");
    await user.type(screen.getByRole("textbox", { name: "Reason for this plan" }), "Updated approved programme");
    current = kind === "version" ? { ...current, version: current.version + 1 } : kind === "source" ? { ...current, sourceToken: "c".repeat(64) } : { ...current, calendar: { ...current.calendar, version: current.calendar.version + 1 } };
    await act(async () => { await client.invalidateQueries({ queryKey: ["project-manager"] }); });
    expect(await screen.findByRole("alert")).toHaveTextContent("Your draft is retained");
    expect(days).toHaveValue(45);
    expect(screen.getByRole("textbox", { name: "Reason for this plan" })).toHaveValue("Updated approved programme");
    expect(screen.getByRole("button", { name: "Save stage plan" })).toBeDisabled();
    fireEvent.submit(days.closest("form")!);
    expect(writes).toHaveLength(0);
    await user.click(screen.getByRole("button", { name: "Discard draft and review latest plan" }));
    expect(days).toHaveValue(40);
    expect(screen.getByRole("textbox", { name: "Reason for this plan" })).toHaveValue("");
  });
  it.each(["date", "days"] as const)("guards a %s-only edit when closing the schedule editor", async field => {
    const user = userEvent.setup(); mount();
    await user.click(await screen.findByRole("button", { name: "Revise stage plan" }));
    if (field === "date") fireEvent.change(screen.getByLabelText("Planned execution start"), { target: { value: "2026-12-15" } });
    else fireEvent.change(screen.getByRole("spinbutton", { name: "Total working days" }), { target: { value: "42" } });
    await user.click(screen.getByRole("button", { name: "Close schedule editor" }));
    const dialog = screen.getByRole("alertdialog", { name: "Discard unsaved item changes?" });
    await user.click(within(dialog).getByRole("button", { name: "Keep editing" }));
    expect(screen.getByLabelText("Planned execution start")).toHaveValue(field === "date" ? "2026-12-15" : "2026-12-14");
    expect(screen.getByRole("spinbutton", { name: "Total working days" })).toHaveValue(field === "days" ? 42 : 40);
    await user.click(screen.getByRole("button", { name: "Close schedule editor" }));
    await user.click(screen.getByRole("button", { name: "Discard and continue" }));
    expect(screen.queryByRole("spinbutton", { name: "Total working days" })).not.toBeInTheDocument();
  });
  it("guards date-only edits on data-router navigation", async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    function Route() { const navigate = useNavigate(); return <><Shell /><button onClick={() => navigate("/elsewhere")}>Leave project</button></>; }
    const router = createMemoryRouter([{ path: "/projects/project-one/execution", element: <Route /> }, { path: "/elsewhere", element: <p>Other page</p> }], { initialEntries: ["/projects/project-one/execution"] });
    render(<QueryClientProvider client={client}><RouterProvider router={router} /></QueryClientProvider>);
    const user = userEvent.setup(); await user.click(await screen.findByRole("button", { name: "Revise stage plan" }));
    fireEvent.change(screen.getByLabelText("Planned execution start"), { target: { value: "2026-12-16" } });
    await user.click(screen.getByRole("button", { name: "Leave project" }));
    expect(await screen.findByRole("alertdialog")).toBeVisible();
    expect(screen.queryByText("Other page")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Discard and continue" }));
    expect(await screen.findByText("Other page")).toBeVisible();
  });
  it("clears the notification query target when changing primary stage", async () => {
    const user = userEvent.setup(); mount("/projects/project-one/execution?stage=execution&query=old-query");
    await screen.findByText("40 working days · plan revision 1");
    await user.click(screen.getByRole("button", { name: /Site Inspection & Mobilization/ }));
    expect(screen.getByLabelText("Current location")).toHaveTextContent("stage=mobilization");
    expect(screen.getByLabelText("Current location")).not.toHaveTextContent("query=");
  });
  it("formats local date-only values without shifting to the browser timezone", () => {
    vi.stubEnv("TZ", "America/Los_Angeles");
    try { expect(stageDate("2027-01-01")).toBe("1 Jan 2027"); } finally { vi.unstubAllEnvs(); }
  });
});
