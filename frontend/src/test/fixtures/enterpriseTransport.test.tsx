import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { transferableAbortController } from "node:util";
import userEvent from "@testing-library/user-event";
import { render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { AppRoutes } from "../../app/router";
import { AuthProvider } from "../../auth/AuthProvider";
import { FeedbackProvider } from "../../components/feedback/FeedbackProvider";
import { server } from "../server";
import { tokenStorage } from "../../api/client";
import type { ProcurementProject, Role } from "../../api/types";
import { installEnterpriseTransport, type EnterpriseScenario } from "./enterpriseTransport";
import type { ProcurementBasketDetail, ProcurementBasketList } from "../../features/procurement/procurementBasketApi";
import { hasValidProcurementModeGroups } from "../../features/procurement/procurementBasketApi";
import type { EstimateDraft } from "../../features/leads/leadsApi";
import type { EstimationCataloguePage, EstimationCatalogueRecommendations } from "../../features/leads/estimationCatalogueApi";
import { procurementProjectsIntegrityError } from "../../features/procurement/procurementPresentation";
import type { PMPortfolio, PMAlert, PMOverview, PMPanel } from "../../features/project-manager/projectManagerTypes";
import type { ExecutionPage, ExecutionWork } from "../../features/execution/executionApi";
import type { PMEstimateView, PMVendorCandidatePage, PMVendorSuggestionPage } from "../../features/project-manager/pmEstimateTypes";
import type { DesignerAssignmentRequestSummary, DesignerSuggestionsPage } from "../../../../shared/projects/designerAssignment";
import type { PMWorkflowView } from "../../../../shared/projects/managerWorkflow";

let transport: ReturnType<typeof installEnterpriseTransport> | undefined;
let cleanup: (() => void) | undefined;
beforeEach(() => {
  vi.stubGlobal("IntersectionObserver", class { observe() {} unobserve() {} disconnect() {} });
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  vi.stubGlobal("URL", class extends URL { static createObjectURL() { return "blob:synthetic-document"; } static revokeObjectURL() {} });
});
afterEach(() => { cleanup?.(); cleanup = undefined; transport?.restore(); transport = undefined; vi.unstubAllGlobals(); });
function mount(route: string, role: Role, state: EnterpriseScenario["state"] = "populated") {
  transport = installEnterpriseTransport({ route, role, state });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity }, mutations: { retry: false } } });
  const router = createMemoryRouter([{ path: "*", element: <AppRoutes /> }], { initialEntries: [route] });
  const view = render(<QueryClientProvider client={client}><FeedbackProvider><AuthProvider><RouterProvider router={router} /></AuthProvider></FeedbackProvider></QueryClientProvider>);
  cleanup = () => { view.unmount(); router.dispose(); client.clear(); };
  return { client, view, router };
}
it("isolates key collection reminder fixtures and uses the same saved boundaries for project details", async () => {
  transport = installEnterpriseTransport({ route: "/designer?qaKeyCollection=red", role: "designer", state: "populated" });
  const inbox = (await (await fetch("/api/v1/designer/key-collection-reminders?limit=1")).json()).data;
  expect(inbox.urgentCount).toBe(2);
  expect(inbox.items).toHaveLength(1);
  expect(inbox.pagination.hasMore).toBe(true);
  const workflow = (await (await fetch("/api/v1/projects/project-aurora-villa/design-workflow")).json()).data;
  expect(workflow.designerHandoff.appointment.timing.zone).toBe("red");
  expect(transport.requests.filter(request => request.unexpected)).toEqual([]);
  transport.restore();
  transport = installEnterpriseTransport({ route: "/client?qaKeyCollection=red", role: "client", state: "populated" });
  expect((await fetch("/api/v1/designer/key-collection-reminders")).status).toBe(403);
});
it("reviews synthetic Designer requests from the shared chip and restores account focus after the last decision", async () => {
  mount("/designer?qaDesignerInbox=ready", "designer");
  const user = userEvent.setup();
  const chip = await screen.findByRole("button", { name: "Assignment requests (2)" });
  expect(screen.queryByText("Harbour Home")).not.toBeInTheDocument();
  chip.focus(); await user.keyboard("{Enter}");
  let dialog = await screen.findByRole("dialog", { name: "Assignment requests" });
  const accept = within(dialog).getByRole("button", { name: "Accept assignment for Harbour Home" });
  await waitFor(() => expect(accept).toBeEnabled());
  await user.click(accept);
  await screen.findByText("Assignment accepted. Your project is now available in Assigned projects.");
  expect(within(dialog).queryByText("Harbour Home")).not.toBeInTheDocument();
  await user.keyboard("{Escape}");
  const remaining = await screen.findByRole("button", { name: "Assignment requests (1)" });
  await waitFor(() => expect(remaining).toHaveFocus());
  await user.keyboard(" ");
  dialog = await screen.findByRole("dialog", { name: "Assignment requests" });
  const decline = within(dialog).getByRole("button", { name: "Decline assignment for Garden Apartment" });
  await waitFor(() => expect(decline).toBeEnabled());
  await user.click(decline);
  await screen.findByText("Assignment declined.");
  expect(within(dialog).getByText("No pending assignment requests.")).toBeVisible();
  await user.keyboard("{Escape}");
  await waitFor(() => expect(screen.getByRole("button", { name: "Synthetic workspace reviewer" })).toHaveFocus());
  expect(screen.queryByRole("button", { name: /Assignment requests/ })).not.toBeInTheDocument();
  expect(transport!.requests.filter(request => request.path.includes("/decision")).map(request => request.status)).toEqual([200, 200]);
  expect(transport!.requests.filter(request => request.unexpected)).toEqual([]);
});

it("keeps the default synthetic Designer inbox empty and rejects other roles", async () => {
  transport = installEnterpriseTransport({ route: "/designer", role: "designer", state: "populated" });
  expect((await (await fetch("/api/v1/designer/assignment-requests")).json()).data.pagination.total).toBe(0);
  transport.restore();
  transport = installEnterpriseTransport({ route: "/client?qaDesignerInbox=ready", role: "client", state: "populated" });
  expect((await fetch("/api/v1/designer/assignment-requests")).status).toBe(403);
});

it("isolates multi-Designer QA requests and closes competitors after a synthetic acceptance", async () => {
  transport = installEnterpriseTransport({ route: "/admin/dashboard?qaDesignerAssignments=ready", role: "super_admin", state: "populated" });
  const prefix = "/api/v1/admin/projects/project-murthy";
  const read = async (search = "") => (await (await fetch(`${prefix}/designer-suggestions?search=${search}`)).json()).data as DesignerSuggestionsPage;
  const post = async (path: string, input: unknown) => fetch(path, { method: "POST", body: JSON.stringify(input) });
  const initial = await read();
  expect(initial.items).toHaveLength(5);
  expect(initial.items.map(item => item.activeProjectCount)).toEqual([0, 1, 3, 5, 8]);
  expect(initial.items.some(item => item.location === null)).toBe(true);
  const send = async (designerId: string, key: string) => (await (await post(`${prefix}/designer-assignment-requests`, {
    designerId, expectedSourceRevision: initial.sourceRevision, idempotencyKey: key
  })).json()).data as DesignerAssignmentRequestSummary;
  const first = await send("qa-designer-1", "first");
  const second = await send("qa-designer-2", "second");
  const searchResult = await read("Nisha");
  expect(searchResult.items).toHaveLength(1);
  expect(searchResult.pendingRequests.map(item => item.id)).toEqual([first.id, second.id]);
  expect(searchResult.pendingRequest).toBeNull();
  window.dispatchEvent(new CustomEvent("enterprise-qa-designer-accept", { detail: { projectId: "project-murthy", designerId: "qa-designer-2" } }));
  const accepted = await read();
  expect(accepted.currentDesigner?.id).toBe("qa-designer-2");
  expect(accepted.pendingRequests).toEqual([]);
  expect(accepted.sourceRevision).not.toBe(initial.sourceRevision);
  expect((await post(`${prefix}/designer-assignment-requests/${first.id}/cancel`, { expectedVersion: 1, idempotencyKey: "late" })).status).toBe(409);
  const otherProject = (await (await fetch("/api/v1/admin/projects/other-project/designer-suggestions")).json()).data as DesignerSuggestionsPage;
  expect(otherProject.currentDesigner).toBeNull();
  expect(otherProject.pendingRequests).toEqual([]);
  expect(transport.requests.some(request => request.unexpected)).toBe(false);
});

it("persists the Overview flag only in its opt-in QA scenario and rejects stale saves", async () => {
  const route = "/admin/configuration/estimation/items/line-1?qaOverview=defaults";
  transport = installEnterpriseTransport({ route, role: "super_admin", state: "populated" });
  const prefix = "/api/v1/admin/ai-estimator-knowledge/main-lines/line-1";
  const sectionPath = `${prefix}/revisions/revision-1/sections/overview`;
  const read = async (path: string) => (await (await fetch(path)).json()).data;
  const initial = await read(sectionPath);
  const item = await read(prefix);
  expect(initial.payload.showByDefault).toBeUndefined();
  const command = { expectedVersion: initial.version, expectedAggregateVersion: item.version,
    payload: { ...initial.payload, showByDefault: true } };
  expect((await fetch(sectionPath, { method: "PUT", body: JSON.stringify(command) })).status).toBe(200);
  expect(await read(sectionPath)).toMatchObject({ version: initial.version + 1, payload: command.payload });
  expect((await fetch(sectionPath, { method: "PUT", body: JSON.stringify(command) })).status).toBe(409);
  transport.restore();
  transport = installEnterpriseTransport({ route: route.split("?")[0]!, role: "super_admin", state: "populated" });
  expect((await fetch(sectionPath, { method: "PUT", body: JSON.stringify(command) })).status).toBe(422);
});

it("serves mixed default flags and refreshes discovery without removing non-default catalogue sources", async () => {
  transport = installEnterpriseTransport({ route: "/estimator-sales/leads/lead-1/estimate?qaEstimateModes=ready&qaBasketCards=ready",
    role: "estimator_sales", state: "populated" });
  const read = async () => (await (await fetch("/api/v1/estimation/catalogue")).json()).data as EstimationCataloguePage;
  const initial = (await read()).items[0]!.subBaskets[0]!.mainLines;
  expect(initial.map(line => line.showByDefault)).toEqual([true, false, undefined]);
  window.dispatchEvent(new CustomEvent("enterprise-qa-estimate-mode-rates", { detail: { mainLineId: initial[0]!.mainLineId, showByDefault: false } }));
  const refreshed = (await read()).items[0]!.subBaskets[0]!.mainLines;
  expect(refreshed).toHaveLength(3);
  expect(refreshed[0]).toMatchObject({ showByDefault: false, modeBaseRatesPaise: initial[0]!.modeBaseRatesPaise });
});

const routes: [string, Role][] = [
  ["/admin/dashboard", "super_admin"], ["/admin/dashboard?tab=projects", "super_admin"],
  ["/admin/projects", "admin"], ["/admin/projects/project-1", "admin"], ["/admin/projects/project-murthy", "super_admin"],
  ["/admin/users", "super_admin"], ["/admin/access-requests", "admin"],
  ["/admin/client-responses", "admin"], ["/admin/client-responses/round-1", "admin"],
  ["/admin/design-approvals", "super_admin"], ["/access-requests/mine", "designer"],
  ["/designer", "designer"], ["/designer/design-plans", "designer"], ["/designer/projects/project-aurora-villa", "designer"],
  ["/manager", "design_manager"], ["/manager/designers/designer-1", "design_manager"], ["/manager/projects/project-aurora-villa", "design_manager"],
  ["/head", "design_head"], ["/client", "client"], ["/client/projects/project-villa", "client"],
  ["/estimator-sales", "estimator_sales"], ["/estimator-sales/leads/lead-1", "estimator_sales"], ["/estimator-sales/leads/lead-1/estimate", "estimator_sales"],
  ["/finance", "finance_head"], ["/finance/projects/project-one", "finance_head"], ["/finance/projects/project%2Ftwo", "finance_head"],
  ["/home", "procurement"], ["/procurement/projects/project-one", "procurement"], ["/vendor", "vendor"], ["/home", "worker_electrician"], ["/home", "site_manager"],
  ["/admin/configuration/estimation", "super_admin"], ["/admin/configuration/estimation/items/line-1", "super_admin"], ["/admin/configuration/estimation/reusable-values", "super_admin"]
];
describe("synthetic enterprise route harness", () => {
  it("scopes PM fixture vendors to each Main Line and enforces link changes on create and reinstate", async () => {
    transport = installEnterpriseTransport({ route: "/projects/pm-cedar/estimations?qaPMEstimates=ready", role: "site_manager", state: "populated" });
    const base = "/api/v1/projects/pm-cedar/pm";
    const read = async <T,>(resource: string) => (await (await fetch(`${base}/${resource}`)).json()).data as T;
    const write = (method: string, resource: string, body: unknown) => fetch(`${base}/${resource}`, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const estimate = await read<PMEstimateView>("estimate");
    const ceiling = await read<PMVendorCandidatePage>("vendor-suggestion-candidates?mainLineId=line-ceiling");
    const storage = await read<PMVendorCandidatePage>("vendor-suggestion-candidates?mainLineId=line-storage");
    expect(ceiling.items.map(vendor => vendor.id)).toEqual(["vendor-ceiling", "vendor-contact", "vendor-inactive"]);
    expect(storage.items.map(vendor => vendor.id)).toEqual(["vendor-joinery", "vendor-contact"]);
    expect(ceiling.items.find(vendor => vendor.id === "vendor-inactive")!.canSuggest).toBe(false);
    const input = { expectedSource: estimate.source, mainLineId: "line-ceiling", vendorId: "vendor-joinery", note: "Synthetic suggestion.", idempotencyKey: "synthetic-command-1" };
    expect(await (await write("POST", "vendor-suggestions", input)).json()).toMatchObject({ error: { code: "VENDOR_SUGGESTION_VENDOR_NOT_LINKED" } });
    const response = await (await write("POST", "vendor-suggestions", { ...input, vendorId: "vendor-contact" })).json();
    expect(response.data.status).toBe("suggested");
    const id = response.data.id as string;
    const update = { expectedSource: estimate.source, expectedVersion: 1, note: input.note, status: "withdrawn", idempotencyKey: "synthetic-command-2" };
    expect((await write("PATCH", `vendor-suggestions/${id}`, update)).status).toBe(200);
    let saved = (await read<PMVendorSuggestionPage>("vendor-suggestions")).items.find(row => row.id === id)!;
    expect(saved.reinstatementAvailability).toEqual({ available: true, reason: null });
    window.dispatchEvent(new CustomEvent("enterprise-qa-pm-vendor-links", { detail: { state: "removed" } }));
    saved = (await read<PMVendorSuggestionPage>("vendor-suggestions")).items.find(row => row.id === id)!;
    expect(saved.reinstatementAvailability?.available).toBe(false);
    expect(saved.bidEligible).toBe(false);
    expect(saved.readinessReasons).toContain("Vendor is no longer linked to this Main Line in Configuration.");
    expect(await (await write("PATCH", `vendor-suggestions/${id}`, { ...update, expectedVersion: 2, status: "suggested" })).json())
      .toMatchObject({ error: { code: "VENDOR_SUGGESTION_VENDOR_NOT_LINKED" } });
    expect((await write("PATCH", `vendor-suggestions/${id}`, { ...update, expectedVersion: 2, note: "Retained history." })).status).toBe(200);
    window.dispatchEvent(new CustomEvent("enterprise-qa-pm-vendor-links", { detail: { state: "unavailable" } }));
    expect(await (await fetch(`${base}/vendor-suggestion-candidates?mainLineId=line-ceiling`)).json())
      .toMatchObject({ error: { code: "PM_MAIN_LINE_VENDOR_CONFIGURATION_UNAVAILABLE" } });
    expect((await read<PMEstimateView>("estimate")).totals).toEqual(estimate.totals);
    expect(transport.requests.some(request => request.unexpected)).toBe(false);
  });

  it("keeps rich project details opt-in with source-backed states and matching issued assignment IDs", async () => {
    const read = async <T,>(path: string) => (await (await fetch(`/api/v1${path}`)).json()).data as T;
    transport = installEnterpriseTransport({ route: "/execution?qaProjectDashboard=ready", role: "site_manager", state: "populated" });
    const original = await read<PMPanel>("/projects/pm-cedar/pm/site");
    expect(original.items).toHaveLength(1);
    expect(original.items[0]!.children).toHaveLength(3);
    transport.restore();

    transport = installEnterpriseTransport({ route: "/projects/pm-cedar/execution?qaProjectDashboard=ready&qaProjectDetail=ready", role: "site_manager", state: "populated" });
    const overview = await read<PMOverview>("/projects/pm-cedar/pm/overview");
    const workflow = await read<PMWorkflowView>("/projects/pm-cedar/pm/workflow");
    expect(workflow).toMatchObject({ projectId: "pm-cedar", version: 0, availability: "unrecorded", plan: null, originalPlan: null, readiness: null, signoff: null, allowedActions: [] });
    expect(workflow.stages.map(stage => stage.key)).toEqual(["handover", "mobilization", "execution", "quality"]);
    expect(workflow.stages.find(stage => stage.key === "execution")?.progress).toBe(overview.project.progress.actual);
    expect(workflow.handover.acknowledgement).toBeNull();
    const site = await read<PMPanel>("/projects/pm-cedar/pm/site");
    expect(overview.project).toMatchObject({ id: "pm-cedar", progress: { actual: 62.5, planned: 70, siteVerified: 3, clientAccepted: 1 } });
    expect(overview.project.issues[0]).toContain("estimate-line-synthetic-");
    expect(site.issues).toHaveLength(1);
    expect(site.items).toHaveLength(3);
    expect(site.items.map(room => room.progress)).toEqual([65.5, 45, null]);
    expect(site.items[2]!.children).toEqual([]);
    const trades = site.items.flatMap(room => room.children ?? []);
    expect(trades).toHaveLength(8);
    expect(trades.map(item => item.progress)).toEqual([10, 35, 0, 100, 100, 75, 100, 30]);
    const portfolio = await read<PMPortfolio>("/project-manager/projects");
    expect(portfolio.alerts.filter(alert => alert.projectId === "pm-cedar").every(alert => trades.some(item => item.id === alert.entityId))).toBe(true);
    const execution = await read<ExecutionPage>("/projects/pm-cedar/execution");
    expect(execution.project).toMatchObject({ id: "pm-cedar", name: overview.project.name });
    expect(execution.items.map(item => item.id)).toEqual(trades.map(item => item.assignmentId));
    expect(execution.projectCounts).toMatchObject({ total: 8, verified: 3, clientAccepted: 1 });
    const work = await read<ExecutionWork>("/execution/work/pm-cedar-work-1");
    expect(work).toMatchObject({ id: "pm-cedar-work-1", projectId: "pm-cedar", itemName: trades[0]!.title, progress: 10 });
    expect(await read("/execution/work/pm-cedar-work-1/history")).toMatchObject({ items: [], total: 0 });
    expect((await read<PMOverview>("/projects/pm-studio/pm/overview")).project.progress.actual).toBe(0);
    expect((await read<PMPanel>("/projects/pm-studio/pm/site")).items).toEqual([]);
    expect((await read<PMOverview>("/projects/pm-terrace/pm/overview")).project.progress.actual).toBeNull();
    const unavailable = await read<PMPanel>("/projects/pm-terrace/pm/site");
    expect(unavailable).toMatchObject({ availability: "source_unavailable" });
    expect(unavailable.items[0]!.children![0]!.progress).toBeNull();
    expect((await fetch("/api/v1/execution/work/pm-terrace-work-1")).status).toBe(404);
    expect(transport.requests.filter(request => request.unexpected)).toEqual([]);

    const removeListener = vi.spyOn(window, "removeEventListener");
    transport.restore();
    expect(removeListener).toHaveBeenCalledWith("enterprise-qa-project-manager", expect.any(Function));
    removeListener.mockRestore();
    transport = installEnterpriseTransport({ route: "/execution?qaProjectDashboard=ready", role: "site_manager", state: "populated" });
    expect(await read<PMPanel>("/projects/pm-cedar/pm/site")).toEqual(original);
  });

  it("opens a rich project's actual assignment and preserves the detail review note", async () => {
    const user = userEvent.setup();
    const { client, router } = mount("/projects/pm-cedar/execution?qaProjectDashboard=ready&qaProjectDetail=ready", "site_manager");
    expect(await screen.findByRole("heading", { name: "Cedar residence" })).toBeVisible();
    expect(await screen.findByRole("navigation", { name: "Project workflow stages" })).toBeVisible();
    expect(await screen.findByRole("heading", { name: "Work monitoring" })).toBeVisible();
    const workRow = await screen.findByRole("article", { name: "POP false ceiling, Ceiling works team, PO-SYNTHETIC-CEDAR" });
    await user.click(within(workRow).getByRole("button"));
    expect(router.state.location.search).toContain("assignment=pm-cedar-work-1");
    expect(await screen.findByRole("heading", { name: "POP false ceiling", level: 2 })).toBeVisible();
    await waitFor(() => expect(client.isFetching()).toBe(0));
    expect(transport!.requests.filter(request => request.unexpected)).toEqual([]);
    await user.keyboard("{Escape}");
    expect(screen.getByText("Project details to review (1)")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Open full detail" }));
    expect(await screen.findByRole("link", { name: "Back to project tabs" })).toBeVisible();
    await user.click(screen.getByRole("link", { name: "Back to project tabs" }));
    expect(await screen.findByRole("navigation", { name: "Project sections" })).toBeVisible();
  });

  it.each(["/execution", "/home"])("renders the opted-in Project Manager dashboard through %s and opens its source project", async path => {
    const user = userEvent.setup();
    const { client, router } = mount(`${path}?qaProjectDashboard=ready&qaProjectDetail=ready`, "site_manager");
    expect(await screen.findByRole("heading", { name: "Project Dashboard" })).toBeVisible();
    const projectLink = await screen.findByRole("link", { name: "Open project Cedar residence" });
    expect(within(screen.getByRole("region", { name: "Project summary" })).getByRole("button", { name: /Active projects 7/ })).toBeVisible();
    expect(router.state.location.pathname).toBe("/execution");
    expect(screen.queryByRole("button", { name: "New project" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "New project" })).not.toBeInTheDocument();
    await user.click(projectLink);
    expect(await screen.findByRole("heading", { name: "Cedar residence" })).toBeVisible();
    expect(await screen.findByRole("heading", { name: "Work monitoring" })).toBeVisible();
    expect(await screen.findByRole("article", { name: "POP false ceiling, Ceiling works team, PO-SYNTHETIC-CEDAR" })).toBeVisible();
    expect(within(screen.getByRole("navigation", { name: "Project sections" })).getAllByRole("link")).toHaveLength(8);
    await user.click(screen.getByRole("link", { name: "All projects" }));
    expect(await screen.findByRole("heading", { name: "Project Dashboard" })).toBeVisible();
    await waitFor(() => expect(client.isFetching()).toBe(0));
    expect(transport!.requests.filter(request => request.unexpected)).toEqual([]);
  });

  it("keeps Project Manager fixtures opt-in, paginates source records and supports refresh failures", async () => {
    const read = async <T,>(path: string) => (await (await fetch(`/api/v1${path}`)).json()).data as T;
    transport = installEnterpriseTransport({ route: "/execution", role: "site_manager", state: "populated" });
    expect((await read<PMPortfolio>("/project-manager/projects")).items).toHaveLength(0);
    transport.restore();
    transport = installEnterpriseTransport({ route: "/execution?qaProjectDashboard=ready", role: "site_manager", state: "populated" });
    const all = await read<PMPortfolio>("/project-manager/projects");
    expect(all).toMatchObject({ total: 7, counts: { active: 7, atRisk: 3, critical: 1, setup: 1, onTrack: 2, incomplete: 1 }, alertTotal: 9 });
    expect(all.alerts).toHaveLength(8);
    expect(all.items.find(project => project.id === "pm-studio")).toMatchObject({ progress: { actual: 0 }, approvedNetPaise: 80000000, plannedEndAt: null, executionDeadline: { date: null, workdays: 56, calculation: { state: "awaiting_start", maximumExecutionWorkdays: 64 } } });
    expect(all.items.find(project => project.id === "pm-terrace")).toMatchObject({ progress: { actual: null }, approvedNetPaise: null, plannedEndAt: null });
    const critical = await read<PMPortfolio>("/project-manager/projects?health=critical");
    expect(critical.total).toBe(1);
    expect(critical.counts).toEqual(all.counts);
    expect(critical.alerts.every(alert => alert.projectId === "pm-cedar")).toBe(true);
    expect((await read<PMPortfolio>("/project-manager/projects?status=all")).total).toBe(8);
    expect((await read<PMPortfolio>("/project-manager/projects?q=Chennai")).items.map(project => project.id)).toEqual(["pm-studio"]);
    expect((await read<PMPortfolio>("/project-manager/projects?health=at_risk")).total).toBe(3);

    for (const [state, status] of [["error", 503], ["denied", 404], ["ready", 200]] as const) {
      window.dispatchEvent(new CustomEvent("enterprise-qa-project-manager", { detail: { state } }));
      expect((await fetch("/api/v1/project-manager/projects")).status).toBe(status);
    }
    expect(transport.requests.filter(request => request.unexpected)).toEqual([]);
    transport.restore();
    transport = installEnterpriseTransport({ route: "/execution?qaProjectDashboard=ready&qaProjectDashboardPaging=ready", role: "site_manager", state: "populated" });
    const first = await read<PMPortfolio>("/project-manager/projects?limit=20&offset=0");
    const second = await read<PMPortfolio>("/project-manager/projects?limit=20&offset=20");
    expect(first.total).toBe(31);
    expect(first.items).toHaveLength(20);
    expect(second.items).toHaveLength(11);
    expect(second.items.some(project => first.items.some(previous => previous.id === project.id))).toBe(false);
    const alerts = await read<{ items: PMAlert[]; total: number }>("/project-manager/alerts?limit=20&offset=20");
    expect(alerts.total).toBe(81);
    expect(alerts.items).toHaveLength(20);
    expect(transport.requests.filter(request => request.unexpected)).toEqual([]);
    transport.restore();
    transport = installEnterpriseTransport({ route: "/execution?qaProjectDashboard=ready", role: "site_manager", state: "empty" });
    expect(await read<PMPortfolio>("/project-manager/projects")).toMatchObject({ total: 0, alertTotal: 0, counts: { active: 0, atRisk: 0 } });
  });

  it("keeps a legacy Project Manager estimate independent from its timeline and planning actions", async () => {
    transport = installEnterpriseTransport({ route: "/projects/pm-garden/execution?qaProjectDashboard=ready&qaProjectDetail=ready", role: "site_manager", state: "populated" });
    const overview = (await (await fetch("/api/v1/projects/pm-garden/pm/overview")).json()).data as PMOverview;
    expect(overview.project.executionDeadline).toMatchObject({ date: null, status: "unavailable", workdays: null });
    expect(overview.project.executionDurationEstimate).toMatchObject({ status: "ready", workdays: 56, calculation: { maximumExecutionWorkdays: 64 } });
    const workflow = (await (await fetch("/api/v1/projects/pm-garden/pm/workflow")).json()).data as PMWorkflowView;
    expect(workflow.executionDurationEstimate).toEqual(overview.project.executionDurationEstimate);
    expect(workflow.allowedActions).toEqual([]);
    expect(workflow.suggestedTotalDays).toBeNull();
    expect(workflow.plan).toBeNull();
    expect(transport.requests.filter(request => request.unexpected)).toEqual([]);
  });

  it("renders component estimate previews, retries failures and saves exact null-rate amounts", async () => {
    const user = userEvent.setup();
    mount("/estimator-sales/leads/lead-1/estimate?qaComponentAmounts=ready", "estimator_sales");
    await screen.findByRole("region", { name: "Estimate items for Living Room" });
    await waitFor(() => expect(screen.getByRole("button", { name: "Save draft" })).toBeEnabled());
    expect(screen.getByRole("region", { name: "In-house amounts by component Sub-Basket" })).toHaveTextContent("₹1,233.33");
    window.dispatchEvent(new CustomEvent("enterprise-qa-component-preview", { detail: { fail: true } }));
    await user.click(screen.getByRole("button", { name: /Increase quantity for.*Ceiling framework/ }));
    await screen.findAllByText("Component amounts could not be calculated. Your inputs are preserved.");
    expect(screen.getByRole("button", { name: "Save draft" })).toBeDisabled();
    window.dispatchEvent(new CustomEvent("enterprise-qa-component-preview", { detail: { fail: false } }));
    await user.click(screen.getByRole("button", { name: "Retry component calculation for Ceiling framework" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Save draft" })).toBeEnabled());
    await user.click(screen.getByRole("button", { name: "Save draft" }));
    await screen.findByText("Estimate draft saved.");
    expect(transport!.requests.filter(request => request.unexpected)).toEqual([]);
  });

  it("renders Procurement component targets and links them to the original source basket", async () => {
    const user = userEvent.setup();
    const { client } = mount("/procurement/projects/project-one?qaComponentAmounts=ready", "procurement");
    const group = await screen.findByRole("region", { name: "Current In-house component costs by Sub-Basket" });
    expect(group).toHaveTextContent("1,150");
    await user.click(within(group).getByText(/Finishes \/ Ceiling/));
    await user.click(within(group).getAllByRole("button", { name: "Open source in Joinery" })[0]!);
    await screen.findByRole("heading", { name: "Joinery" });
    await screen.findByText("No vendors are classified for this main basket.");
    await waitFor(() => expect(client.isFetching()).toBe(0));
    expect(await screen.findByRole("region", { name: "Current In-house component costs by Sub-Basket" })).toHaveTextContent("Ceiling framework");
    expect(screen.getByRole("button", { name: "Send bid invitations" })).toBeDisabled();
    expect(transport!.requests.filter(request => request.unexpected)).toEqual([]);
  });
  it("gates the recommendation scrolling fixture without changing mode or basket defaults", async () => {
    const read = async <T,>(path: string) => (await (await fetch(`/api/v1${path}`)).json()).data as T;
    for (const query of ["qaRecommendationScroll=ready", "qaEstimateModes=ready", "qaEstimateModes=ready&qaBasketCards=ready"]) {
      transport = installEnterpriseTransport({ route: `/estimator-sales/leads/lead-1/estimate?${query}`, role: "estimator_sales", state: "populated" });
      const catalogue = await read<EstimationCataloguePage>("/estimation/catalogue");
      expect(catalogue.items.flatMap((basket) => basket.subBaskets.flatMap((subBasket) => subBasket.mainLines))
        .some((line) => line.mainLineId === "line-probable-source")).toBe(false);
      if (query === "qaEstimateModes=ready") {
        expect(catalogue.items).toHaveLength(2);
        const recommendations = await read<EstimationCatalogueRecommendations>("/estimation/catalogue/recommendations?mainLineIds=line-ceiling");
        expect(recommendations.sources[0]?.rules).toEqual([]);
      }
      if (query.includes("qaBasketCards")) {
        const draft = await read<EstimateDraft>("/leads/lead-1/estimate");
        expect(draft.lineItems).toHaveLength(0);
        expect(catalogue.items).toHaveLength(6);
      }
      expect(transport.requests.filter((request) => request.unexpected)).toEqual([]);
      transport.restore();
    }
  });

  it("serves current optional, required, shared and sub-basket rules with two unequal scrolling rooms", async () => {
    transport = installEnterpriseTransport({ route: "/estimator-sales/leads/lead-1/estimate?qaEstimateModes=ready&qaRecommendationScroll=ready",
      role: "estimator_sales", state: "populated" });
    const read = async <T,>(path: string) => (await (await fetch(`/api/v1${path}`)).json()).data as T;
    const catalogue = await read<EstimationCataloguePage>("/estimation/catalogue");
    const lines = catalogue.items.flatMap((basket) => basket.subBaskets.flatMap((subBasket) => subBasket.mainLines));
    expect(catalogue.items).toHaveLength(6);
    expect(lines).toHaveLength(35);
    const initial = await read<EstimateDraft>("/leads/lead-1/estimate");
    expect(initial.rooms).toMatchObject([{ id: "living-room", sqft: 192 }, { id: "master-bedroom", sqft: 143 }]);
    expect(initial.lineItems).toHaveLength(70);
    expect(initial.selectedMainBasketIds).toHaveLength(6);
    expect(initial.lineItems.filter((line) => line.included)).toHaveLength(4);
    const totals = initial.rooms.map((room) => initial.lineItems.filter((line) => line.source === "configuration" && line.roomId === room.id && line.included)
      .reduce((total, line) => total + (line.amountPaise ?? 0), 0));
    expect(totals[0]).not.toBe(totals[1]);

    const sourceIds = ["line-ceiling", "line-probable-source", "line-required-source", "line-mixed-source", "line-subbasket-source", "line-unavailable-source"];
    const recommendations = await read<EstimationCatalogueRecommendations>(`/estimation/catalogue/recommendations?mainLineIds=${sourceIds.join(",")}`);
    for (const source of recommendations.sources) {
      const line = lines.find((item) => item.mainLineId === source.mainLineId)!;
      expect(source).toMatchObject({ available: true, revisionId: line.revisionId, revisionVersion: line.revisionVersion, itemVersion: line.itemVersion });
      for (const rule of source.rules.filter((item) => item.available && item.targetKind === "main_line")) {
        const target = lines.find((item) => item.mainLineId === rule.targetMainLineId)!;
        expect(rule).toMatchObject({ targetRevisionId: target.revisionId, targetRevisionVersion: target.revisionVersion, targetItemVersion: target.itemVersion });
      }
    }
    const rules = (id: string) => recommendations.sources.find((source) => source.mainLineId === id)!.rules;
    expect(rules("line-probable-source")).toMatchObject([{ requirement: "can", targetMainLineId: "line-cove" }]);
    expect(rules("line-required-source")).toMatchObject([{ requirement: "must", targetMainLineId: "line-cove" }]);
    expect(rules("line-mixed-source")).toMatchObject([{ requirement: "must", targetMainLineId: "line-painting" }, { requirement: "can", targetMainLineId: "line-cove" }]);
    const subBasketRule = rules("line-subbasket-source")[0]!;
    expect(subBasketRule).toMatchObject({ requirement: "can", targetKind: "sub_basket", unavailableChildCount: 0 });
    expect(subBasketRule.children).toHaveLength(2);
    for (const child of subBasketRule.children!) {
      const target = lines.find((item) => item.mainLineId === child.mainLineId)!;
      expect(child).toMatchObject({ available: true, revisionId: target.revisionId, revisionVersion: target.revisionVersion, itemVersion: target.itemVersion });
    }
    expect(rules("line-unavailable-source")).toMatchObject([{ requirement: "can", available: false, completionRequired: true }]);

    const lineItems = initial.lineItems.map((line) => line.source === "configuration" && line.roomId === "living-room" && line.mainLineId === "line-probable-source"
      ? { ...line, included: true } : line);
    expect((await fetch("/api/v1/leads/lead-1/estimate", { method: "PUT", body: JSON.stringify({ ...initial, expectedVersion: 1, lineItems }) })).status).toBe(200);
    const saved = await read<EstimateDraft>("/leads/lead-1/estimate");
    expect(saved.version).toBe(2);
    expect(await read("/estimate-item-reviews/estimates/" + saved.id)).toEqual({ items: [], total: 0, estimateVersion: 2 });
    expect(saved.lineItems.filter((line) => line.included)).toHaveLength(5);
    expect(saved.lineItems.filter((line) => line.source === "configuration" && line.mainLineId === "line-cove").every((line) => !line.included)).toBe(true);
    expect(transport.requests.filter((request) => request.unexpected)).toEqual([]);
  });

  it("renders the recommendation scrolling fixture with a saved summary and unopened review", async () => {
    const { client } = mount("/estimator-sales/leads/lead-1/estimate?qaEstimateModes=ready&qaRecommendationScroll=ready", "estimator_sales");
    await screen.findByRole("navigation", { name: "Primary navigation" });
    await waitFor(() => expect(client.isFetching()).toBe(0));
    expect(await screen.findByRole("button", { name: "Review recommendations" })).toBeInTheDocument();
    expect(screen.queryByRole("dialog", { name: "Recommendations for Living Room" })).not.toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: /Ambient ceiling details/ })).not.toBeChecked();
    expect(screen.getByRole("checkbox", { name: /Final timber finish inspection/ })).toBeInTheDocument();
    expect(transport?.requests.filter((request) => request.unexpected)).toEqual([]);
  });

  it("enables only the scrolling fixture's read-only Messages navigation and destination", async () => {
    vi.stubGlobal("matchMedia", (query: string) => ({ matches: query.includes("min-width") || query.includes("pointer: fine"),
      media: query, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
    transport = installEnterpriseTransport({ route: "/estimator-sales/leads/lead-1/estimate?qaEstimateModes=ready", role: "estimator_sales", state: "populated" });
    const defaultAuthorization = (await (await fetch("/api/v1/auth/authorization")).json()).data;
    expect(defaultAuthorization.permissions).not.toContain("chat.read");
    transport.restore();
    mount("/estimator-sales/leads/lead-1/estimate?qaEstimateModes=ready&qaRecommendationScroll=ready", "estimator_sales");
    const navigation = await screen.findByRole("navigation", { name: "Project sections" });
    const link = await within(navigation).findByRole("link", { name: "Messages" });
    expect(link).toHaveAttribute("href", "/projects/project-1/messages");
    await waitFor(() => expect(transport?.requests.some((request) => request.path === "/projects/project-1/chat/events" && request.status === 200)).toBe(true));
    expect(transport?.requests.filter((request) => request.unexpected || request.method !== "GET")).toEqual([]);
    cleanup?.(); cleanup = undefined; transport?.restore();
    const { client } = mount("/projects/project-1/messages?qaEstimateModes=ready&qaRecommendationScroll=ready", "estimator_sales");
    expect(await screen.findByRole("textbox", { name: "Message the project team" })).toBeDisabled();
    expect(await screen.findByText("Sending is not available for your current access.")).toBeVisible();
    await waitFor(() => expect(client.isFetching()).toBe(0));
    expect(transport?.requests.some((request) => request.path === "/projects/project-1/chat/messages" && request.status === 200)).toBe(true);
    expect(transport?.requests.filter((request) => request.unexpected || request.method !== "GET")).toEqual([]);
    expect((await fetch("/api/v1/projects/project-1/chat/messages", { method: "POST", body: "{}" })).status).toBe(422);
  });

  it("provides six basket cards with description and empty states only in the opted-in fixture", async () => {
    transport = installEnterpriseTransport({
      route: "/estimator-sales/leads/lead-1/estimate?qaEstimateModes=ready&qaBasketCards=ready",
      role: "estimator_sales", state: "populated"
    });
    const catalogue = (await (await fetch("/api/v1/estimation/catalogue")).json()).data;
    expect(catalogue.items).toHaveLength(6);
    expect(catalogue.items[0]).toMatchObject({ name: "POP / Gypsum", description: expect.stringContaining("gypsum boards") });
    expect(catalogue.items[4]).toMatchObject({ name: "Electrical Works", description: null, subBaskets: [] });
    const draft = (await (await fetch("/api/v1/leads/lead-1/estimate")).json()).data;
    expect(draft).toMatchObject({ selectedMainBasketIds: ["basket-ceiling"], lineItems: [], totalPaise: 0 });
    expect(transport.requests.every((request) => !request.unexpected)).toBe(true);
  });

  it("round trips mode pricing only in the gated local estimate scenario", async () => {
    const route = "/estimator-sales/leads/lead-1/estimate?qaEstimateModes=ready";
    transport = installEnterpriseTransport({ route, role: "estimator_sales", state: "populated" });
    const path = "/api/v1/leads/lead-1/estimate";
    const read = async () => (await (await fetch(path)).json()).data as EstimateDraft;
    const initial = await read();
    expect(initial).toMatchObject({ version: 1, subtotalPaise: 170_000, gstPaise: 30_600, totalPaise: 200_600 });
    expect(initial.lineItems.filter((line) => line.included)).toHaveLength(2);
    const lineItems = initial.lineItems.map((line) => line.source === "configuration" && line.mainLineId === "line-ceiling"
      ? { ...line, pricingMode: "in_house", rateSource: "manual", ratePaise: 12_345 } : line);
    const response = await fetch(path, { method: "PUT", body: JSON.stringify({ ...initial, expectedVersion: initial.version, lineItems }) });
    expect(response.status).toBe(200);
    expect(await read()).toMatchObject({ version: 2, subtotalPaise: 173_450, gstPaise: 31_221, totalPaise: 204_671 });
    expect((await read()).lineItems[0]).toMatchObject({ pricingMode: "in_house", rateSource: "manual", ratePaise: 12_345 });

    window.dispatchEvent(new CustomEvent("enterprise-qa-estimate-mode-rates", { detail: {
      mainLineId: "line-ceiling", modeBaseRatesPaise: { pmc: 21_000, sub_vendor: 22_000, in_house: 23_000 }
    } }));
    expect((await read()).lineItems[0]).toMatchObject({ ratePaise: 12_345, sourceRevisionVersion: 4 });
    window.dispatchEvent(new CustomEvent("enterprise-qa-estimate-mode-rates", { detail: {
      mainLineId: "line-painting", modeBaseRatesPaise: { pmc: 2_000, sub_vendor: 3_500, in_house: 4_000 }
    } }));
    const updated = await read();
    expect(updated.lineItems[3]).toMatchObject({ pricingMode: "sub_vendor", rateSource: "configuration", ratePaise: 3_500, sourceRevisionVersion: 6 });
    expect(updated.subtotalPaise).toBe(193_450);
    const catalogue = (await (await fetch("/api/v1/estimation/catalogue")).json()).data;
    expect(catalogue.items[0].subBaskets[0].mainLines[1].modeBaseRatesPaise.pmc).toBeNull();
    expect(catalogue.items[0].subBaskets[0].mainLines[2].modeBaseRatesPaise.pmc).toBe(0);
    expect((await fetch("/api/v1/projects", { method: "POST", body: "{}" })).status).toBe(422);
    expect(transport.requests.filter((request) => request.unexpected)).toEqual([]);

    transport.restore();
    transport = installEnterpriseTransport({ route: "/estimator-sales/leads/lead-1/estimate", role: "estimator_sales", state: "populated" });
    expect((await fetch(path, { method: "PUT", body: JSON.stringify(initial) })).status).toBe(422);
    transport.restore();
    transport = installEnterpriseTransport({ route, role: "estimator_sales", state: "mutation-error" });
    expect((await fetch(path, { method: "PUT", body: JSON.stringify(initial) })).status).toBe(422);
  });
  it("renders the populated mode-pricing fixture without unknown reads", async () => {
    const { client } = mount("/estimator-sales/leads/lead-1/estimate?qaEstimateModes=ready", "estimator_sales");
    await screen.findByRole("navigation", { name: "Primary navigation" });
    await waitFor(() => expect(client.isFetching()).toBe(0));
    await waitFor(() => expect(screen.getByRole("radio", { name: "PMC pricing mode for False ceiling, Ceiling finishes, False ceiling in Living Room", checked: true })).toBeInTheDocument());
    expect(transport?.requests.filter((request) => request.unexpected)).toEqual([]);
  });
  it.each(routes)("renders %s as %s with only registered mock reads", async (route, role) => {
    const { client, router } = mount(route, role);
    await screen.findByRole("navigation", { name: "Primary navigation" });
    if (route === "/home" && role === "site_manager") {
      await screen.findByRole("heading", { name: "Project Dashboard" });
      await screen.findByRole("heading", { name: "No assigned projects" });
      expect(router.state.location.pathname).toBe("/execution");
      expect(transport!.requests).toEqual(expect.arrayContaining([
        expect.objectContaining({ method: "GET", path: "/project-manager/projects", status: 200, unexpected: false })
      ]));
    }
    await waitFor(() => expect(client.isFetching()).toBe(0));
    expect(transport?.requests.filter((r) => r.unexpected), JSON.stringify(transport?.requests.filter((r) => r.unexpected))).toEqual([]);
    expect(document.body.textContent).not.toMatch(/Unexpected Application Error|Synthetic QA render failed|Cannot read properties/);
    expect(document.querySelector("main")).toBeTruthy();
  });
  it("serves default procurement reads while keeping configured modes opt-in", async () => {
    transport = installEnterpriseTransport({ route: "/procurement/projects/project-one", role: "procurement", state: "populated" });
    const defaultPreparation = (await (await fetch("/api/v1/procurement/projects/project-one/purchase-order-preparation")).json()).data;
    const defaultRequests = (await (await fetch("/api/v1/procurement/projects/project-one/purchase-order-requests?limit=50&offset=0")).json()).data;
    expect(defaultPreparation).toMatchObject({ projectId: "project-one", itemCount: 0, readyItemCount: 0, netPaise: 0 });
    expect(defaultPreparation.estimateLines).toHaveLength(5);
    expect(defaultPreparation.estimateLines.every((line: { itemIds: string[]; mode: unknown }) => line.itemIds.length === 0 && line.mode === null)).toBe(true);
    expect(defaultRequests).toEqual({ items: [], total: 0, limit: 50, offset: 0 });
    expect(transport.requests.every((request) => request.status === 200 && !request.unexpected)).toBe(true);

    transport.restore();
    transport = installEnterpriseTransport({ route: "/procurement/projects/project-one?qaProcurementModes=ready", role: "procurement", state: "populated" });
    const readyPreparation = (await (await fetch("/api/v1/procurement/projects/project-one/purchase-order-preparation")).json()).data;
    expect(readyPreparation).toMatchObject({ projectId: "project-one", itemCount: 2, readyItemCount: 2, netPaise: 170000 });
    expect(readyPreparation.estimateLines).toHaveLength(5);
    expect(readyPreparation.estimateLines[0].mode.preview).toMatchObject({ mode: "pmc", finalVendorChargesPaise: null });
    expect(readyPreparation.estimateLines[1].mode.state).toBe("exception");
    expect(transport.requests).toEqual([{ method: "GET", path: "/procurement/projects/project-one/purchase-order-preparation", status: 200, unexpected: false }]);
  });
  it("saves and clears only the populated Standard basket's synthetic project rate", async () => {
    const route = "/procurement/projects/project-one?qaStandardBasket=ready";
    const path = "/api/v1/procurement/projects/project-one/baskets/basket-carpentry";
    transport = installEnterpriseTransport({ route, role: "procurement", state: "populated" });
    const initial = (await (await fetch(path)).json()).data;
    expect(initial.standardCost.totalPaise).toBe(135_000);
    expect(initial.lines[0]).toMatchObject({ baseUnitRatePaise: 1_250, projectRate: { version: 0, overridePaise: null } });
    const save = (body: object) => fetch(`${path}/base-rate`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const input = { sourceLineItemKey: "living-room:CA01", baseRatePaise: 1_500, expectedVersion: 0,
      expectedEstimateSource: initial.estimateSource, expectedPreparationDigest: initial.preparationDigest, idempotencyKey: "rate-one" };
    const saved = await save(input);
    expect(saved.status).toBe(200);
    expect((await saved.json()).data).toMatchObject({ projectId: "project-one", mainBasketId: "basket-carpentry",
      sourceLineItemKey: input.sourceLineItemKey, projectRate: { version: 1, overridePaise: 1_500 } });
    const updated = (await (await fetch(path)).json()).data;
    expect(updated.lines[0]).toMatchObject({ baseUnitRatePaise: 1_500,
      projectRate: { version: 1, overridePaise: 1_500 }, standardCost: { baseCostPaise: 120_000, adjustedCostPaise: 132_000 } });
    expect(updated.standardCost.totalPaise).toBe(157_000);
    expect(updated.preparationDigest).not.toBe(initial.preparationDigest);
    const list = (await (await fetch("/api/v1/procurement/projects/project-one/baskets")).json()).data;
    expect(list.baskets[0].standardCost.totalPaise).toBe(157_000);
    expect(list.modeGroups[1]).toMatchObject({ mode: "sub_vendor", currentCostPaise: 157_000,
      baskets: [{ id: "basket-carpentry", currentCostPaise: 157_000 }] });
    const stale = await save({ ...input, idempotencyKey: "rate-stale" });
    expect(stale.status).toBe(409);
    const cleared = await save({ ...input, baseRatePaise: null, expectedVersion: 1,
      expectedPreparationDigest: updated.preparationDigest, idempotencyKey: "rate-clear" });
    expect(cleared.status).toBe(200);
    expect((await cleared.json()).data.projectRate).toEqual({ version: 2, overridePaise: null });
    const afterClear = (await (await fetch(path)).json()).data;
    expect(afterClear.lines[0]).toMatchObject({ baseUnitRatePaise: 1_250, projectRate: { version: 2, overridePaise: null } });
    expect(afterClear.standardCost.totalPaise).toBe(135_000);
    const replay = await save(input);
    expect(replay.status).toBe(200);
    expect((await replay.json()).data.projectRate).toEqual({ version: 1, overridePaise: 1_500 });
    expect(((await (await fetch(path)).json()).data).standardCost.totalPaise).toBe(135_000);
    expect(transport.requests.filter((request) => request.unexpected)).toEqual([]);

    transport.restore();
    transport = installEnterpriseTransport({ route, role: "procurement", state: "mutation-error" });
    expect((await save(input)).status).toBe(422);
  });
  it("opens the designer drawing with the protected image and saved annotation geometry", async () => {
    mount("/designer/design-plans?estimate=estimate-aurora-villa", "designer");
    await userEvent.click(await screen.findByRole("button", { name: "Preview" }));
    const panel = await screen.findByRole("dialog", { name: "Living Room Electrical Plan preview" });
    expect(await within(panel).findByText("Review ceiling alignment")).toBeInTheDocument();
    expect(transport?.requests.some((r) => r.path === "/estimate-design-revisions/revision-estimate-aurora-villa/image" && r.status === 200)).toBe(true);
    expect(transport?.requests.filter((r) => r.unexpected)).toEqual([]);
  });
  it("opens client drawing approval and keeps the immutable decision local", async () => {
    mount("/client/projects/project-villa", "client");
    await userEvent.click(await screen.findByText(/Design review/, { selector: "summary" }));
    await userEvent.click(await screen.findByRole("button", { name: "Approve Front elevation" }));
    const dialog = screen.getByRole("dialog", { name: "Approve Front elevation?" });
    await userEvent.click(within(dialog).getByRole("button", { name: "Confirm approval" }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("Synthetic QA");
    expect(transport?.requests.filter((r) => r.unexpected)).toEqual([]);
  });
  it("opens the shared client estimate drawing review with nonempty annotation content", async () => {
    mount("/client?estimate=estimate-1", "client");
    await userEvent.click(await screen.findByRole("button", { name: "Preview Living Room Electrical Plan" }));
    const dialog = screen.getByRole("dialog", { name: "Living Room Electrical Plan preview" });
    expect(await within(dialog).findByRole("textbox", { name: "Change summary" })).toBeVisible();
    expect(await within(dialog).findByText("Review ceiling alignment")).toBeInTheDocument();
    expect(transport?.requests.filter((r) => r.unexpected)).toEqual([]);
  });
  it("opens the full uploaded plan using its original 1200 by 800 geometry", async () => {
    mount("/client?estimate=estimate-1", "client");
    await userEvent.click(await screen.findByRole("button", { name: "Open uploaded plan Aurora space plan.pdf" }));
    const canvas = await screen.findByTestId("annotation-canvas");
    expect(canvas).toBeInTheDocument();
    expect(transport?.requests.some((r) => r.path === "/client/estimate-plan-pages/page-estimate-1/current-image" && r.status === 200)).toBe(true);
    expect(transport?.requests.filter((r) => r.unexpected)).toEqual([]);
  });
  it("serves local SVG crop geometry and a valid protected PDF response", async () => {
    transport = installEnterpriseTransport({ route: "/client/projects/project-villa", role: "client", state: "populated" });
    const image = await fetch("/api/v1/design-section-revisions/revision-2/image");
    expect(image.headers.get("Content-Type")).toBe("image/svg+xml");
    const markup = await image.text();
    expect(markup).toContain('viewBox="10 20 600 400"');
    expect(markup).toContain('aria-labelledby="synthetic-plan-title"');
    expect(markup).toContain('<title id="synthetic-plan-title">Aurora Villa synthetic review plan</title>');
    const pdf = await fetch("/api/v1/design-versions/qa-approved-document/download");
    expect(pdf.headers.get("Content-Type")).toBe("application/pdf");
    const body = await pdf.text();
    expect(body).toMatch(/^%PDF-1.4/);
    const xrefOffset = Number(body.match(/startxref\n(\d+)/)?.[1]);
    expect(body.slice(xrefOffset, xrefOffset + 4)).toBe("xref");
    expect(transport.requests.every((r) => !r.unexpected && r.status === 200)).toBe(true);
  });
  it("loads the approved designer version with matching immutable section records", async () => {
    mount("/designer/projects/project-aurora-villa", "designer");
    expect(await screen.findByText("Sections submitted to the client. This version is read-only.")).toBeVisible();
    expect(await screen.findByRole("button", { name: "Submit sections to client" })).toBeDisabled();
    expect(transport?.requests.some((request) => request.path === "/design-versions/qa-approved-document/sections" && request.status === 200)).toBe(true);
    expect(transport?.requests.filter((request) => request.unexpected)).toEqual([]);
  });
  it("opens the protected read-only workflow document in its contextual panel", async () => {
    mount("/client/projects/project-villa", "client");
    const view = await screen.findByRole("button", { name: "View Aurora internal kickoff.pdf" });
    expect(screen.queryByRole("button", { name: /^Client Kick off —/ })).not.toBeInTheDocument();
    await waitFor(() => expect(view).toBeEnabled());
    await userEvent.click(view);
    const dialog = screen.getByRole("dialog", { name: "Aurora internal kickoff.pdf" });
    expect(within(dialog).getByTitle("Designer’s Internal Kick off document: Aurora internal kickoff.pdf")).toHaveAttribute("src", "blob:synthetic-document");
    expect(transport?.requests.filter((r) => r.unexpected)).toEqual([]);
  });
  it.each(["empty", "error", "denied"] as const)("renders the %s state without unregistered traffic", async (state) => {
    const { client } = mount("/admin/projects", "admin", state);
    await screen.findByRole("navigation", { name: "Primary navigation" });
    await waitFor(() => expect(client.isFetching()).toBe(0));
    expect(transport?.requests.filter((r) => r.unexpected)).toEqual([]);
    expect(document.body.textContent).not.toMatch(/Unexpected Application Error|Cannot read properties/);
    if (state === "denied") expect(transport?.requests.every((r) => ["/auth/me", "/auth/authorization", "/daily-critical-tasks", "/daily-critical-tasks/current", "/chat/availability"].includes(r.path)), JSON.stringify(transport?.requests)).toBe(true);
  });
  it("keeps stored session data untouched and rejects mutations locally", async () => {
    window.localStorage.setItem("lisno.auth.token", "existing-test-session");
    transport = installEnterpriseTransport({ route: "/admin/dashboard", role: "super_admin", state: "populated" });
    tokenStorage.set("replacement-synthetic");
    tokenStorage.clear();
    expect(window.localStorage.getItem("lisno.auth.token")).toBe("existing-test-session");
    const response = await fetch("/api/v1/projects", { method: "POST", body: "{}" });
    expect(response.status).toBe(422);
    expect(transport.requests).toEqual([{ method: "POST", path: "/projects", status: 422, unexpected: false }]);
  });
  it("serves exact individual and combined In-house previews only for the opt-in QA route", async () => {
    transport = installEnterpriseTransport({
      route: "/admin/configuration/estimation/items/line-1?qaInHouse=ready",
      role: "super_admin",
      state: "populated"
    });
    const labor = { baseRatePaise: 30_000, lowQuantityLimit: "5", impactBps: 1_000,
      minimumMarkupBps: 2_500, startingMarkupBps: 3_500 };
    const material = { baseRatePaise: 70_000, lowQuantityLimit: "2", impactBps: 500,
      minimumMarkupBps: 2_000, startingMarkupBps: 3_000 };
    const request = (body: object) => fetch("/api/v1/admin/ai-estimator-knowledge/preview", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body)
    });

    const individual = await request({ modeCalculation: labor, quantity: "1", quantityScale: 2,
      modeCalculationMarkupBasis: "starting", modeCalculationDiscountBps: 500 });
    expect(individual.status).toBe(200);
    expect((await individual.json()).data.modeCalculation).toEqual({
      revisedUnitRatePaise: 33_000,
      revisedAmountPaise: 33_000,
      floorPricePaise: 44_000,
      maximumDiscountBps: 1_333,
      discountBasis: "selling_price",
      totalPaise: 48_231,
      appliedImpactBps: 1_000,
      discount: { rateBps: 500, totalBeforeDiscountPaise: 50_769, amountPaise: 2_538 }
    });

    const combined = await request({ inHouseCalculation: { labor, material }, quantity: "1", quantityScale: 2,
      modeCalculationMarkupBasis: "starting", modeCalculationDiscountBps: 500 });
    expect(combined.status).toBe(200);
    expect((await combined.json()).data.inHouseCalculation).toMatchObject({
      labor: { maximumDiscountBps: 1_333, totalPaise: 48_231 },
      material: { maximumDiscountBps: 1_250, totalPaise: 99_750 },
      totalPaise: 147_981
    });
    expect(transport.requests).toEqual([
      { method: "POST", path: "/admin/ai-estimator-knowledge/preview", status: 200, unexpected: false },
      { method: "POST", path: "/admin/ai-estimator-knowledge/preview", status: 200, unexpected: false }
    ]);
  });
  it("makes unexpected GET requests visible without passing them to a backend", async () => {
    transport = installEnterpriseTransport({ route: "/admin/dashboard", role: "super_admin", state: "populated" });
    expect((await fetch("/api/v1/unregistered")).status).toBe(501);
    expect(screen.getByRole("alert")).toHaveTextContent("blocked unexpected request");
  });
  it("blocks native upload transport and surfaces the upload error", async () => {
    server.close();
    try {
    transport = installEnterpriseTransport({ route: "/admin/dashboard", role: "super_admin", state: "populated" });
    const xhr = new XMLHttpRequest();
    const onerror = vi.fn(); xhr.onerror = onerror;
    xhr.open("POST", "/api/v1/upload"); xhr.setRequestHeader("Authorization", "synthetic"); xhr.send(new FormData());
    await waitFor(() => expect(onerror).toHaveBeenCalledOnce());
    expect(transport.requests[0]).toMatchObject({ status: 0, path: "/api/v1/upload" });
    } finally {
      transport?.restore(); transport = undefined;
      server.listen({ onUnhandledRequest: "error" });
    }
  });
});


describe("Procurement mode group browser scenario", () => {
  it("opts in to mixed groups with all category photos while preserving existing Standard fixtures", async () => {
    transport = installEnterpriseTransport({ route: "/procurement/projects/project-one?qaProcurementGroups=ready", role: "procurement", state: "populated" });
    const list = (await (await fetch("/api/v1/procurement/projects/project-one/baskets")).json()).data as ProcurementBasketList;
    expect(hasValidProcurementModeGroups(list)).toBe(true);
    expect(list.baskets).toHaveLength(19);
    expect(list.modeGroups!.map((group) => [group.mode, group.basketCount, group.includedLineCount])).toEqual([
      ["in_house", 6, 6], ["sub_vendor", 6, 7], ["pmc", 8, 8], ["unrecorded", 1, 1]
    ]);
    expect(list.modeGroups![0]!.currentCostPaise).toBeNull();
    expect(list.modeGroups![1]!.currentCostPaise).toBe(124_000);
    expect(list.modeGroups![2]!.currentCostPaise).toBe(172_000);
    expect(list.baskets.filter((basket) => basket.name === "POP / Gypsum").map((basket) => basket.id)).toEqual(["basket-mixed", "basket-duplicate"]);
    const detail = (await (await fetch("/api/v1/procurement/projects/project-one/baskets/basket-mixed")).json()).data as ProcurementBasketDetail;
    expect(detail.lines.map((line) => [line.estimateMode?.approvedClassification, line.estimateMode?.mode])).toEqual([
      ["standard", "sub_vendor"], ["special", "sub_vendor"], ["special", "in_house"], ["special", "pmc"]
    ]);
    expect(detail.lines.map(line => [line.mode?.executionPolicy?.intent, line.mode?.decision?.mode,
      line.mode?.preview?.mode, line.mode?.decision?.quantity, line.mode?.preview?.quantity])).toEqual([
      ["execution", "sub_vendor", "sub_vendor", "1", "1"],
      ["execution", "sub_vendor", "sub_vendor", "1", "1"],
      ["execution", "in_house", "in_house", "1", "1"],
      ["pmc", "pmc", "pmc", "1", "1"]
    ]);
    expect(transport.requests.every((request) => request.method === "GET" && !request.unexpected)).toBe(true);
    transport.restore();
    transport = installEnterpriseTransport({ route: "/procurement/projects/project-one?qaStandardBasket=ready", role: "procurement", state: "populated" });
    const standard = (await (await fetch("/api/v1/procurement/projects/project-one/baskets")).json()).data as ProcurementBasketList;
    expect(standard.baskets).toHaveLength(1);
    expect(standard.baskets[0]?.id).toBe("basket-carpentry");
    expect(standard.modeGroups![1]!.currentCostPaise).toBe(135_000);
    expect(hasValidProcurementModeGroups(standard)).toBe(true);
  });

  it("returns three empty groups only for the empty opted-in scenario", async () => {
    transport = installEnterpriseTransport({ route: "/procurement/projects/project-one?qaProcurementGroups=ready", role: "procurement", state: "empty" });
    const list = (await (await fetch("/api/v1/procurement/projects/project-one/baskets")).json()).data as ProcurementBasketList;
    expect(list.baskets).toEqual([]);
    expect(hasValidProcurementModeGroups(list)).toBe(true);
    expect(list.modeGroups!.map((group) => [group.basketCount, group.currentCostPaise, group.readinessPercent])).toEqual([
      [0, 0, null], [0, 0, null], [0, 0, null]
    ]);
  });
});

describe("Procurement project gallery browser scenario", () => {
  it("keeps unequal gallery records opt-in and reconciles them with real posted expense lineage", async () => {
    transport = installEnterpriseTransport({ route: "/procurement?qaProcurementGallery=ready", role: "procurement", state: "populated" });
    const projects = (await (await fetch("/api/v1/procurement/projects")).json()).data as ProcurementProject[];
    expect(projects.map((project) => [project.projectId, project.taskStatus, project.clientName])).toEqual([
      ["project-one", "in_progress", "Asha Rao"],
      ["project-gallery-north", "open", "Dev Mehta and Kavya Mehta"],
      ["project-gallery-cedar", "completed", null]
    ]);
    expect(procurementProjectsIntegrityError(projects)).toBeNull();
    expect(projects.map((project) => project.sections.reduce((sum, section) => sum + section.estimatedAmountPaise, 0)))
      .toEqual([197_000, 8_500_000, 8_000]);
    expect(projects.map((project) => project.sections.reduce((sum, section) => sum + section.actualSpendPaise, 0)))
      .toEqual([125_000, 8_500_000, 12_500]);
    const list = (await (await fetch("/api/v1/procurement/projects/project-one/baskets")).json()).data as ProcurementBasketList;
    expect(hasValidProcurementModeGroups(list)).toBe(true);
    expect(list.baskets).toHaveLength(3);
    expect(list.baskets.reduce((sum, basket) => sum + basket.approvedEstimatePaise, 0)).toBe(197_000);
    expect(list.estimateSource).toMatchObject({ estimateId: projects[0]!.estimateId, estimateVersion: projects[0]!.estimateVersion });
    expect(transport.requests.every((request) => request.method === "GET" && !request.unexpected)).toBe(true);

    transport.restore();
    transport = installEnterpriseTransport({ route: "/procurement", role: "procurement", state: "populated" });
    const normal = (await (await fetch("/api/v1/procurement/projects")).json()).data as ProcurementProject[];
    expect(normal).toHaveLength(1);
    expect(normal[0]!.sections.reduce((sum, section) => sum + section.estimatedAmountPaise, 0)).toBe(375_000);
  });

  it("renders Projects with local filters and navigates by project ID into the full mixed-mode basket", async () => {
    // React Router creates native Requests on navigation; align their signal with Node's runtime.
    const controller = transferableAbortController();
    vi.stubGlobal("AbortController", controller.constructor);
    vi.stubGlobal("AbortSignal", controller.signal.constructor);
    const { client, router } = mount("/procurement?qaProcurementGallery=ready", "procurement");
    const workspace = await screen.findByRole("region", { name: "Projects" });
    await within(workspace).findByRole("link", { name: "View procurement items for Aurora Villa" });
    await waitFor(() => expect(client.isFetching()).toBe(0));
    const before = [...transport!.requests];
    await userEvent.type(within(workspace).getByRole("searchbox", { name: "Search projects" }), "  AuRoRa  ");
    await userEvent.selectOptions(within(workspace).getByRole("combobox", { name: "Project status" }), "in_progress");
    expect(within(workspace).getAllByRole("article")).toHaveLength(1);
    expect(within(workspace).getByRole("region", { name: "Procurement portfolio summary" })).toHaveTextContent("₹87,050.00");
    expect(transport!.requests).toEqual(before);
    await userEvent.click(within(workspace).getByRole("link", { name: "View procurement items for Aurora Villa" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/procurement/projects/project-one"));
    const card = await screen.findByRole("button", { name: "Open POP / Gypsum in PMC" });
    await userEvent.click(card);
    expect(await screen.findByText("PMC ceiling supervision")).toBeVisible();
    expect(screen.getByText("Standard POP finish")).toBeVisible();
    expect(screen.getByText("Special cove finish")).toBeVisible();
    expect(screen.getByText("In-house ceiling trim")).toBeVisible();
    expect(router.state.location.search).toContain("basket=basket-mixed");
    expect(transport!.requests.filter((request) => request.unexpected)).toEqual([]);
    expect(transport!.requests.every((request) => request.method === "GET")).toBe(true);
  });

  it("offers a separate valid long-currency scenario without changing default screenshots", async () => {
    transport = installEnterpriseTransport({ route: "/procurement?qaProcurementGallery=large", role: "procurement", state: "populated" });
    const projects = (await (await fetch("/api/v1/procurement/projects")).json()).data as ProcurementProject[];
    expect(procurementProjectsIntegrityError(projects)).toBeNull();
    expect(projects[1]!.sections[0]!.estimatedAmountPaise).toBe(123_456_789_012);
    expect(projects[1]!.sections[0]!.actualSpendPaise).toBe(123_456_789_012);
  });
});
