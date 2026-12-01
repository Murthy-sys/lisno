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
import { DesignerCustomCostingInbox, DesignerCustomCostingPage, DesignerCustomCostingQueue } from "./DesignerCustomCostingPage";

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
  it.each(["queue", "popup"])("shows request context without duration or Main Lines in the %s", async view => {
    const item = { ...customCostingRequestFixture(), projectLocation: "Bengaluru", preferredLanguage: "english",
      projectDuration: { status: "tentative", workdays: 17 },
      mainLines: [{ name: "Custom cabinet", quantity: 2 }, { name: "Custom cabinet", quantity: 1.5 }] };
    server.use(http.get("/api/v1/designer/custom-costing-requests", () => HttpResponse.json({
      data: { items: [item], pagination: { total: 1, offset: 0, limit: 20, hasMore: false } },
    })));
    const user = userEvent.setup();
    renderWithQuery(<MemoryRouter>{view === "popup" ? <DesignerCustomCostingInbox /> : <DesignerCustomCostingQueue />}</MemoryRouter>);
    if (view === "popup") {
      expect(screen.queryByRole("table", { name: "Main Lines" })).not.toBeInTheDocument();
      await user.click(await screen.findByRole("button", { name: "Custom item costing (1)" }));
    }
    expect(await screen.findByText("Bengaluru")).toBeVisible();
    expect(screen.getByText("Preferred language")).toBeVisible();
    expect(screen.getByText("English")).toBeVisible();
    expect(screen.queryByText("Project duration")).not.toBeInTheDocument();
    expect(screen.queryByText("17 Designer working days · Tentative")).not.toBeInTheDocument();
    expect(screen.queryByRole("table", { name: "Main Lines" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Accept costing request for Harbour House" })).toBeEnabled();
  });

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

  it("applies the unit price in one decision without resending an unchanged quantity", async () => {
    const workspace = customCostingFixture();
    workspace.lines[0] = { ...workspace.lines[0]!, canEditQuantity: true, quantityDecimalScale: 2 };
    let draftWrites = 0;
    let approved: Record<string, unknown> | undefined;
    server.use(http.get(endpoint, () => HttpResponse.json({ data: workspace })), http.put(`${endpoint}/lines/line-one`, () => {
      draftWrites += 1; return HttpResponse.json({ data: workspace });
    }), http.post(`${endpoint}/lines/line-one/decision`, async ({ request }) => {
      approved = await request.json() as Record<string, unknown>;
      // Legacy servers may return contradictory flags after approval.
      workspace.lines[0] = { ...workspace.lines[0]!, version: 2, state: "approved", draft: approved.costs as CustomCostInputs,
        unitRatePaise: 12500, amountPaise: 87500, canSave: true, canApprove: true, canRequestChanges: true };
      workspace.approvedCount = 1; workspace.readyToSend = true; workspace.blockers = [];
      return HttpResponse.json({ data: workspace });
    }));
    const user = userEvent.setup(); renderPage();
    const input = await screen.findByRole("textbox", { name: "Base cost for Custom cabinet, Kitchen" });
    const panel = screen.getByRole("region", { name: customCostingFixture().projectName });
    expect(panel).toContainElement(input);
    expect(within(panel).getByRole("heading", { name: "Custom cabinet" })).toBeVisible();
    expect(within(panel).getByText("GST is added automatically to the estimate.")).toBeVisible();
    expect(within(panel).queryByText("Client unit selling rate before GST")).not.toBeInTheDocument();
    await user.type(input, "100.25");
    await user.click(screen.getByRole("button", { name: "Save price for Custom cabinet" }));
    expect(await screen.findByText("Price saved and estimate updated.")).toBeVisible();
    expect(approved).toEqual({ decision: "approve", costs: { kind: "unit", baseCostPaise: 10025 },
      expectedSourceFingerprint: "b".repeat(64), expectedLineVersion: 1, expectedAssignmentVersion: 2, idempotencyKey: expect.any(String) });
    expect(draftWrites).toBe(0);
    expect(screen.queryByRole("textbox", { name: "Base cost for Custom cabinet, Kitchen" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Save price|Approve custom cost|Request changes/ })).not.toBeInTheDocument();
    expect(screen.getByText("₹100.25")).toBeVisible();
  });

  it("keeps the Configuration blocker with the item and preserves distinct request blockers", async () => {
    const workspace = customCostingFixture();
    const lineBlocker = "Current Main Line Configuration is unavailable.";
    const requestBlocker = "Open the estimate for editing before changing custom costs.";
    workspace.blockers = ["The Designer must approve the current cost of every included Custom item before sending.",
      "Restore current Configuration for the selected Custom items before requesting Designer costing.", requestBlocker];
    workspace.lines[0] = { ...workspace.lines[0]!, blockers: [lineBlocker], canSave: false, canApprove: false, canRequestChanges: false };
    server.use(http.get(endpoint, () => HttpResponse.json({ data: workspace })));
    renderPage();
    const item = await screen.findByRole("region", { name: "Costing for Custom cabinet, Kitchen" });
    expect(within(item).getByText(lineBlocker)).toBeVisible();
    expect(screen.getByText(requestBlocker)).toBeVisible();
    expect(screen.queryByText(/Restore current Configuration for the selected/)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Save price/ })).not.toBeInTheDocument();
  });

  it("validates the entered price and keeps it after the server rejects the write", async () => {
    let attempts = 0;
    server.use(http.get(endpoint, () => HttpResponse.json({ data: customCostingFixture() })),
      http.post(`${endpoint}/lines/line-one/decision`, () => {
        attempts += 1;
        return HttpResponse.json({ error: { code: "VALIDATION_ERROR", message: "The cost was rejected." } }, { status: 400 });
      }));
    const user = userEvent.setup(); renderPage();
    const input = await screen.findByRole("textbox", { name: "Base cost for Custom cabinet, Kitchen" });
    const save = screen.getByRole("button", { name: "Save price for Custom cabinet" });
    await user.type(input, "0");
    await user.click(save);
    expect(await screen.findByText(/Enter a positive amount/)).toBeVisible();
    expect(attempts).toBe(0);
    await user.clear(input);
    await user.type(input, "100.25");
    await user.click(save);
    expect(await screen.findByText("The cost was rejected.")).toBeVisible();
    expect(attempts).toBe(1);
    expect(input).toHaveValue("100.25");
  });

  it("saves an edited quantity with the price and keeps both fields after a rejected save", async () => {
    const workspace = customCostingFixture();
    const original = workspace.lines[0]!;
    workspace.lines[0] = { ...original, canEditQuantity: true, quantityDecimalScale: 2 };
    const commands: Record<string, unknown>[] = [];
    server.use(http.get(endpoint, () => HttpResponse.json({ data: workspace })),
      http.post(`${endpoint}/lines/line-one/decision`, async ({ request }) => {
        commands.push(await request.json() as Record<string, unknown>);
        if (commands.length === 1) return HttpResponse.json({ error: { code: "VALIDATION_ERROR", message: "The cost was rejected." } }, { status: 400 });
        workspace.lines[0] = { ...workspace.lines[0]!, quantity: 2.25, state: "approved", version: 2, canSave: false, canEditQuantity: false };
        return HttpResponse.json({ data: workspace });
      }));
    const user = userEvent.setup(); renderPage();
    const quantity = await screen.findByRole("textbox", { name: /^Quantity for Custom cabinet, Kitchen/ });
    const price = screen.getByRole("textbox", { name: "Base cost for Custom cabinet, Kitchen" });
    const save = screen.getByRole("button", { name: "Save price for Custom cabinet" });
    expect(quantity).toHaveValue(String(original.quantity));
    await user.type(price, "100.25");
    await user.clear(quantity);
    await user.type(quantity, "2.251");
    await user.click(save);
    expect(screen.getByText("Enter a positive quantity with up to 2 decimal places.")).toBeVisible();
    expect(commands).toHaveLength(0);
    await user.clear(quantity);
    await user.type(quantity, "2.25");
    await user.click(save);
    expect(await screen.findByText("The cost was rejected.")).toBeVisible();
    expect(quantity).toHaveValue("2.25");
    expect(price).toHaveValue("100.25");
    await user.click(save);
    expect(await screen.findByText("Price saved and estimate updated.")).toBeVisible();
    expect(commands).toHaveLength(2);
    for (const command of commands) expect(command).toMatchObject({ decision: "approve", quantity: 2.25,
      costs: { kind: "unit", baseCostPaise: 10025 } });
    expect(screen.queryByRole("textbox", { name: /^Quantity for Custom cabinet, Kitchen/ })).not.toBeInTheDocument();
    expect(screen.getByText("2.25")).toBeVisible();
  });

  it("keeps the latest saved quantity after refreshing a price-only edit", async () => {
    const workspace = customCostingFixture();
    workspace.lines[0] = { ...workspace.lines[0]!, quantity: 2, canEditQuantity: true, quantityDecimalScale: 2 };
    const commands: Record<string, unknown>[] = [];
    server.use(http.get(endpoint, () => HttpResponse.json({ data: workspace })),
      http.post(`${endpoint}/lines/line-one/decision`, async ({ request }) => {
        commands.push(await request.json() as Record<string, unknown>);
        if (commands.length === 1) {
          workspace.lines[0] = { ...workspace.lines[0]!, quantity: 5, sourceFingerprint: "c".repeat(64) };
          return HttpResponse.json({ error: { code: "CUSTOM_COSTING_CONFLICT", message: "The estimate changed." } }, { status: 409 });
        }
        return HttpResponse.json({ data: workspace });
      }));
    const user = userEvent.setup(); renderPage();
    const quantity = await screen.findByRole("textbox", { name: /^Quantity for Custom cabinet, Kitchen/ });
    const price = screen.getByRole("textbox", { name: "Base cost for Custom cabinet, Kitchen" });
    const save = screen.getByRole("button", { name: "Save price for Custom cabinet" });
    expect(quantity).toHaveValue("2");
    await user.type(price, "100.25");
    await user.click(save);
    await user.click(await screen.findByRole("button", { name: "Refresh current costing" }));
    await waitFor(() => expect(quantity).toHaveValue("5"));
    expect(price).toHaveValue("100.25");
    await user.click(await screen.findByRole("button", { name: "I reviewed the current scope" }));
    await user.click(save);
    await waitFor(() => expect(commands).toHaveLength(2));
    expect(commands[1]).toMatchObject({ expectedSourceFingerprint: "c".repeat(64), costs: { kind: "unit", baseCostPaise: 10025 } });
    expect(commands[1]).not.toHaveProperty("quantity");
  });

  it("shows a measurement-derived quantity without allowing edits", async () => {
    const workspace = customCostingFixture();
    workspace.lines[0] = { ...workspace.lines[0]!, canEditQuantity: false, quantityDecimalScale: 2,
      quantityEditBlocker: "Update the measurements in the estimate to change this quantity." };
    server.use(http.get(endpoint, () => HttpResponse.json({ data: workspace })));
    renderPage();
    expect(await screen.findByText("Update the measurements in the estimate to change this quantity.")).toBeVisible();
    expect(screen.queryByRole("textbox", { name: /^Quantity for Custom cabinet, Kitchen/ })).not.toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Base cost for Custom cabinet, Kitchen" })).toBeEnabled();
  });

  it("keeps labour and material inputs separate and validates a changes-request reason", async () => {
    const workspace = customCostingFixture(); workspace.lines[0] = { ...workspace.lines[0]!, pricingMode: "in_house", components: [{ id: "component-one", name: "Joinery", laborRequired: true, materialRequired: true }] };
    let body: Record<string, unknown> | undefined;
    server.use(http.get(endpoint, () => HttpResponse.json({ data: workspace })), http.post(`${endpoint}/lines/line-one/decision`, async ({ request }) => { body = await request.json() as Record<string, unknown>; return HttpResponse.json({ data: workspace }); }));
    const user = userEvent.setup(); renderPage();
    await user.type(await screen.findByRole("textbox", { name: "Labour base cost for Joinery, Custom cabinet, Kitchen" }), "25.10");
    await user.type(screen.getByRole("textbox", { name: "Material base cost for Joinery, Custom cabinet, Kitchen" }), "45.20");
    await user.click(screen.getByRole("button", { name: "Save price for Custom cabinet" }));
    await waitFor(() => expect(body?.costs).toEqual({ kind: "components", components: [{ componentId: "component-one", laborCostPaise: 2510, materialCostPaise: 4520 }] }));
    await user.click(screen.getByText("Review options"));

    const changes = screen.getByRole("button", { name: "Request changes for Custom cabinet" }); await waitFor(() => expect(changes).toBeEnabled()); await user.click(changes);
    expect(await screen.findByText("Enter a reason before requesting changes.")).toBeVisible();
  });

  it("does not offer cost commands with revoked decision permission", async () => {
    access.decide = false; server.use(http.get(endpoint, () => HttpResponse.json({ data: customCostingFixture() })));
    renderPage(); expect(await screen.findByRole("textbox", { name: "Base cost for Custom cabinet, Kitchen" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Save price for Custom cabinet" })).toBeDisabled();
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
    expect(within(unfinished).getByRole("button", { name: "Save price for Custom cabinet" })).toBeEnabled();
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
