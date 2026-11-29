import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { http, HttpResponse } from "msw";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CustomCostInputs } from "../../../../shared/estimation/estimateCustomCosting";
import { authorizationFor } from "../../test/authFixtures";
import { renderWithQuery } from "../../test/render";
import { server } from "../../test/server";
import { customCostingFixture, customCostingRequestFixture } from "../leads/customCosting.test-support";
import { DesignerCustomCostingPage, DesignerCustomCostingQueue } from "./DesignerCustomCostingPage";

const access = vi.hoisted(() => ({ decide: true, id: "designer-one" }));
vi.mock("../../auth/AuthProvider", () => ({ useAuth: () => ({ user: { id: access.id, role: "designer" }, authorization: authorizationFor("designer", [
  "estimation.custom_costing.read", "design.custom_costing.read", ...(access.decide ? ["design.custom_costing.decide" as const] : [])
]) }) }));
beforeEach(() => { access.decide = true; access.id = "designer-one"; });
const endpoint = "/api/v1/estimates/estimate-one/custom-costing";
function renderPage() { return renderWithQuery(<MemoryRouter initialEntries={["/designer/custom-costing/estimate-one"]}><Routes>
  <Route path="/designer/custom-costing/:estimateId" element={<DesignerCustomCostingPage />} />
</Routes></MemoryRouter>); }

describe("Designer custom costing", () => {
  it("accepts a request using only its safe preview and opens the separate costing workspace", async () => {
    let item = customCostingRequestFixture(); let body: unknown;
    server.use(http.get("/api/v1/designer/custom-costing-requests", () => HttpResponse.json({ data: { items: [item], pagination: { total: 1, offset: 0, limit: 20, hasMore: false } } })),
      http.post("/api/v1/designer/custom-costing-requests/request-one/decision", async ({ request }) => { body = await request.json(); item = { ...item, status: "accepted", version: 2, canDecide: false, canOpenWorkspace: true }; return HttpResponse.json({ data: item }); }));
    const user = userEvent.setup(); renderWithQuery(<MemoryRouter><DesignerCustomCostingQueue /></MemoryRouter>);
    await user.click(await screen.findByRole("button", { name: "Accept costing request for Harbour House" }));
    await waitFor(() => expect(body).toEqual({ expectedVersion: 1, decision: "accept", idempotencyKey: expect.any(String) }));
    expect(await screen.findByRole("link", { name: "Open costing for Harbour House" })).toHaveAttribute("href", "/designer/custom-costing/estimate-one");
    expect(screen.queryByLabelText(/Base cost/)).not.toBeInTheDocument();
  });

  it("saves unit base cost in paise and requires a separate explicit approval", async () => {
    const workspace = customCostingFixture(); let saved: Record<string, unknown> | undefined; let approved: Record<string, unknown> | undefined;
    server.use(http.get(endpoint, () => HttpResponse.json({ data: workspace })), http.put(`${endpoint}/lines/line-one`, async ({ request }) => {
      saved = await request.json() as Record<string, unknown>; workspace.lines[0] = { ...workspace.lines[0]!, version: 2, state: "cost_draft", canApprove: true, draft: saved.costs as CustomCostInputs, unitRatePaise: 12500, amountPaise: 87500 };
      return HttpResponse.json({ data: workspace });
    }), http.post(`${endpoint}/lines/line-one/decision`, async ({ request }) => { approved = await request.json() as Record<string, unknown>;
      // Legacy servers may return contradictory flags after a successful approval.
      workspace.lines[0] = { ...workspace.lines[0]!, version: 3, state: "approved", canSave: true, canApprove: true, canRequestChanges: true }; workspace.approvedCount = 1; workspace.readyToSend = true; workspace.blockers = [];
      return HttpResponse.json({ data: workspace }); }));
    const user = userEvent.setup(); renderPage();
    const input = await screen.findByRole("textbox", { name: "Base cost for Custom cabinet, Kitchen" }); await user.type(input, "100.25");
    await user.click(screen.getByRole("button", { name: "Save costing for Custom cabinet" }));
    expect(await screen.findByText("Cost draft saved. Approval is a separate action.")).toBeVisible();
    expect(saved).toMatchObject({ costs: { kind: "unit", baseCostPaise: 10025 }, expectedSourceFingerprint: "b".repeat(64), expectedLineVersion: 1, expectedAssignmentVersion: 2 });
    expect(approved).toBeUndefined();
    const approve = await screen.findByRole("button", { name: "Approve custom cost for Custom cabinet" }); await waitFor(() => expect(approve).toBeEnabled()); await user.click(approve);
    await waitFor(() => expect(approved).toMatchObject({ decision: "approve", expectedLineVersion: 2, expectedAssignmentVersion: 2 }));
    expect(approved).not.toHaveProperty("costs");
    expect(await screen.findByText("Costing decision saved.")).toBeVisible();
    expect(screen.queryByRole("textbox", { name: "Base cost for Custom cabinet, Kitchen" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Save costing|Approve custom cost|Request changes/ })).not.toBeInTheDocument();
    expect(screen.getByText("₹100.25")).toBeVisible();
    expect(screen.getByText("All Custom item costs are approved. These items are read-only.")).toBeVisible();
  });

  it("keeps labour and material inputs separate and validates a changes-request reason", async () => {
    const workspace = customCostingFixture(); workspace.lines[0] = { ...workspace.lines[0]!, pricingMode: "in_house", components: [{ id: "component-one", name: "Joinery", laborRequired: true, materialRequired: true }] };
    let body: Record<string, unknown> | undefined;
    server.use(http.get(endpoint, () => HttpResponse.json({ data: workspace })), http.put(`${endpoint}/lines/line-one`, async ({ request }) => { body = await request.json() as Record<string, unknown>; return HttpResponse.json({ data: workspace }); }));
    const user = userEvent.setup(); renderPage();
    await user.type(await screen.findByRole("textbox", { name: "Labour base cost for Joinery, Custom cabinet, Kitchen" }), "25.10");
    await user.type(screen.getByRole("textbox", { name: "Material base cost for Joinery, Custom cabinet, Kitchen" }), "45.20");
    await user.click(screen.getByRole("button", { name: "Save costing for Custom cabinet" }));
    await waitFor(() => expect(body?.costs).toEqual({ kind: "components", components: [{ componentId: "component-one", laborCostPaise: 2510, materialCostPaise: 4520 }] }));
    const changes = screen.getByRole("button", { name: "Request changes for Custom cabinet" }); await waitFor(() => expect(changes).toBeEnabled()); await user.click(changes);
    expect(await screen.findByText("Enter a reason before requesting changes.")).toBeVisible();
  });

  it("does not offer cost commands with revoked decision permission", async () => {
    access.decide = false; server.use(http.get(endpoint, () => HttpResponse.json({ data: customCostingFixture() })));
    renderPage(); expect(await screen.findByRole("textbox", { name: "Base cost for Custom cabinet, Kitchen" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Save costing for Custom cabinet" })).toBeDisabled();
  });

  it.each(["approved", "changes_requested"] as const)("renders %s costing as plain saved values with no repeated actions", async state => {
    const workspace = customCostingFixture(); const original = workspace.lines[0]!;
    const decision = { id: "decision-one", action: state, designer: { id: "designer-one", name: "Mira" }, occurredAt: "2026-11-29T10:00:00Z", note: "Recorded decision note", sourceFingerprint: original.sourceFingerprint };
    workspace.lines[0] = { ...original, state, draft: { kind: "unit", baseCostPaise: 100000 }, unitRatePaise: state === "approved" ? 169231 : null,
      amountPaise: state === "approved" ? 1184617 : null, canSave: false, canApprove: false, canRequestChanges: false, latestDecision: decision, history: [decision] };
    server.use(http.get(endpoint, () => HttpResponse.json({ data: workspace }))); renderPage();
    const section = await screen.findByRole("region", { name: "Costing for Custom cabinet, Kitchen" });
    expect(within(section).getByText("₹1,000.00")).toBeVisible();
    expect(within(section).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(section).queryByRole("button")).not.toBeInTheDocument();
    expect(within(section).getByRole("link", { name: "View cost approval history" })).toHaveAttribute("href", "/designer/cost-approval-history");
    if (state === "changes_requested") expect(within(section).getByText("Waiting for revised scope or a new costing assignment.")).toBeVisible();
  });

  it("keeps an unfinished sibling actionable while an approved component line is read-only", async () => {
    const workspace = customCostingFixture(); const open = workspace.lines[0]!;
    workspace.lines = [{ ...open, lineId: "closed-line", name: "Approved joinery", state: "approved", pricingMode: "in_house",
      components: [{ id: "component-one", name: "Joinery", laborRequired: true, materialRequired: true }],
      draft: { kind: "components", components: [{ componentId: "component-one", laborCostPaise: 2510, materialCostPaise: 4520 }] },
      canSave: true, canApprove: true, canRequestChanges: true }, open];
    workspace.requiredCount = 2; workspace.approvedCount = 1;
    server.use(http.get(endpoint, () => HttpResponse.json({ data: workspace }))); renderPage();
    const completed = await screen.findByRole("region", { name: "Costing for Approved joinery, Kitchen" });
    expect(within(completed).getByText("₹25.10")).toBeVisible(); expect(within(completed).getByText("₹45.20")).toBeVisible();
    expect(within(completed).queryByRole("textbox")).not.toBeInTheDocument(); expect(within(completed).queryByRole("button")).not.toBeInTheDocument();
    const unfinished = screen.getByRole("region", { name: "Costing for Custom cabinet, Kitchen" });
    expect(within(unfinished).getByRole("textbox", { name: "Base cost for Custom cabinet, Kitchen" })).toBeEnabled();
    expect(within(unfinished).getByRole("button", { name: "Save costing for Custom cabinet" })).toBeEnabled();
  });

  it.each(["approved", "changes_requested"] as const)("hides every cost action for %s despite legacy true flags", async state => {
    const workspace = customCostingFixture();
    workspace.lines[0] = { ...workspace.lines[0]!, state, canSave: true, canApprove: true, canRequestChanges: true,
      draft: { kind: "unit", baseCostPaise: 100000 }, unitRatePaise: 169231, amountPaise: 169231 };
    let writes = 0;
    server.use(http.get(endpoint, () => HttpResponse.json({ data: workspace })),
      http.put(`${endpoint}/lines/line-one`, () => { writes += 1; return HttpResponse.json({ data: workspace }); }),
      http.post(`${endpoint}/lines/line-one/decision`, () => { writes += 1; return HttpResponse.json({ data: workspace }); }));
    renderPage();
    const section = await screen.findByRole("region", { name: "Costing for Custom cabinet, Kitchen" });
    expect(within(section).getByText("₹1,000.00")).toBeVisible();
    expect(within(section).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(section).queryByRole("button")).not.toBeInTheDocument();
    expect(writes).toBe(0);
  });

  it("does not offer workspace or decision actions for completed accepted requests", async () => {
    const item = { ...customCostingRequestFixture(), status: "accepted" as const, canDecide: false, canOpenWorkspace: false };
    const queried: string[] = [];
    server.use(http.get("/api/v1/designer/custom-costing-requests", ({ request }) => {
      const status = new URL(request.url).searchParams.get("status") ?? ""; queried.push(status);
      return HttpResponse.json({ data: { items: status === "accepted" ? [item] : [], pagination: { total: status === "accepted" ? 1 : 0, offset: 0, limit: 20, hasMore: false } } });
    }));
    const user = userEvent.setup(); renderWithQuery(<MemoryRouter><DesignerCustomCostingQueue /></MemoryRouter>);
    await screen.findByText("No costing requests in this view.");
    expect(screen.getByRole("option", { name: "Active costing tasks" })).toHaveProperty("selected", true);
    await user.selectOptions(screen.getByLabelText("Show costing requests"), "accepted"); await screen.findByText("Harbour House");
    expect(queried).toEqual(["", "accepted"]);
    expect(screen.queryByRole("link", { name: /Open costing/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Accept|Decline/ })).not.toBeInTheDocument();
  });
});
