import axe from "axe-core";
import { useState } from "react";
import { act, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { renderWithQuery } from "../../test/render";
import { server } from "../../test/server";
import { ProcurementMainLineProvider, useMainLineDraft, useProcurementMainLine } from "./ProcurementMainLineContext";
import { LifecycleWorkspace } from "./lifecycle/LifecycleWorkspace";
import { lifecycleFixtures } from "./lifecycle/lifecycleFixtures.test-support";
import type { LifecycleItemScope } from "./lifecycle/lifecycleApi";

const path = "/api/v1/procurement/projects/project-a/lifecycle";
const scope = (id: string, roomName: string): LifecycleItemScope => ({ id, projectId: "project-a", estimateId: "estimate-a", estimateVersion: 1, estimateReviewRoundId: null, sourceLineItemKey: `line-${id}`, mainLineId: "same-catalog-line", basketId: "basket-a", itemName: "Royal Emulsion", roomId: `room-${id}`, roomName });
const scopes = [scope("scope-a", "Living room"), scope("scope-b", "Bedroom")];
function Probe() {
  const context = useProcurementMainLine();
  return context?.selected ? <Draft key={context.selected.id} id={context.selected.id} /> : <p>No selected item</p>;
}
function Draft({ id }: { id: string }) {
  const [value, setValue] = useState(""); const [pending, setPending] = useState(false);
  useMainLineDraft(Boolean(value), pending);
  return <><output aria-label="Selected occurrence">{id}</output><label>Draft note<input value={value} onChange={event => setValue(event.target.value)} /></label><button onClick={() => setPending(!pending)}>{pending ? "Finish save" : "Begin save"}</button></>;
}
function setup({ entry = "?basket=basket-a", catalog = scopes, workspace = false }: { entry?: string; catalog?: LifecycleItemScope[]; workspace?: boolean } = {}) {
  const fixture = lifecycleFixtures(); fixture.summary.source.itemScopes = catalog;
  const reads: string[] = [];
  server.use(http.get(path, () => HttpResponse.json({ data: fixture.summary })),
    http.get(`${path}/inspections`, ({ request }) => {
      const id = new URL(request.url).searchParams.get("scopeId") ?? "project"; reads.push(id);
      return HttpResponse.json({ data: { ...fixture.inspections, scope: catalog.find(item => item.id === id), visits: [], total: 0, plan: null, requiredCount: 0, completedCount: 0, history: [], allowedActions: ["configure_schedule"], ownerChoices: [{ id: "pm-a", name: "PM owner" }], schedule: { id: `inspection-schedule:${id}`, scope: catalog.find(item => item.id === id), version: 1, intervalDays: id === "scope-a" ? 2 : 3, ownerId: "pm-a", timezone: "Asia/Kolkata", state: "pending_issue", nextTask: null, latestVisitId: null } } });
    }));
  const router = createMemoryRouter([{ path: "/", element: <ProcurementMainLineProvider projectId="project-a" actorId="buyer-a">{workspace ? <LifecycleWorkspace projectId="project-a" actorId="buyer-a" /> : <Probe />}</ProcurementMainLineProvider> }], { initialEntries: [`/${entry}`] });
  const view = renderWithQuery(<RouterProvider router={router} />);
  return { ...view, router, fixture, reads };
}

describe("Main Line lifecycle context", () => {
  it("opens the exact Main Line from a Procurement inspection notification link", async () => {
    const { reads } = setup({ entry: "?tab=progress&entity=scope-b&scope=scope-b&basket=basket-a", workspace: true });
    await waitFor(() => expect(reads).toContain("scope-b"));
    expect(reads).not.toContain("scope-a");
    expect(screen.getByRole("combobox", { name: "Main Line item" })).toHaveValue("scope-b");
    expect(screen.getAllByText(/Royal Emulsion · Bedroom/).length).toBeGreaterThan(0);
  });
  it("opens Admin escalation as a scoped inspection without a Procurement provider", async () => {
    const fixture = lifecycleFixtures(); fixture.summary.source.itemScopes = scopes;
    const reads: string[] = [];
    const adminPath = "/api/v1/admin/projects/project-a/procurement-lifecycle";
    server.use(http.get(adminPath, () => HttpResponse.json({ data: fixture.summary })),
      http.get(`${adminPath}/inspections`, ({ request }) => {
        reads.push(new URL(request.url).searchParams.get("scopeId") ?? "project");
        return HttpResponse.json({ data: { ...fixture.inspections, scope: scopes[1], visits: [], allowedActions: [], schedule: null } });
      }));
    const router = createMemoryRouter([{ path: "/", element: <LifecycleWorkspace projectId="project-a" actorId="admin-a" audience="admin" /> }],
      { initialEntries: ["/?tab=progress&scope=scope-b&basket=basket-a&inspectionScope=scope-b"] });
    renderWithQuery(<RouterProvider router={router} />);
    expect(await screen.findByRole("heading", { name: "Royal Emulsion · Bedroom" })).toBeVisible();
    await waitFor(() => expect(reads).toEqual(["scope-b"]));
    expect(screen.queryByRole("button", { name: "Escalate" })).not.toBeInTheDocument();
  });
  it("requires explicit choice for repeated catalog lines and preserves item/room identity", async () => {
    setup(); const user = userEvent.setup();
    await screen.findByRole("option", { name: "Royal Emulsion · Bedroom" });
    expect(screen.getByText("No selected item")).toBeVisible();
    await user.selectOptions(screen.getByRole("combobox", { name: "Main Line item" }), "scope-b");
    expect(screen.getByLabelText("Selected occurrence")).toHaveTextContent("scope-b");
  });
  it("auto-selects only a single item and keeps its source identity in the URL", async () => {
    const { router } = setup({ catalog: [scopes[0]!] });
    await waitFor(() => expect(router.state.location.search).toContain("scope=scope-a"));
    expect(screen.getByLabelText("Selected occurrence")).toHaveTextContent("scope-a");
  });
  it("shows stale URLs explicitly without selecting a different item", async () => {
    setup({ entry: "?basket=basket-a&scope=removed", catalog: [scopes[0]!] });
    expect(await screen.findByRole("alert")).toHaveTextContent("no longer available");
    expect(screen.queryByLabelText("Draft note")).not.toBeInTheDocument();
  });
  it("guards both explicit selection and browser navigation with discard/keep-editing", async () => {
    const { router } = setup({ entry: "?basket=basket-a&scope=scope-a" }); const user = userEvent.setup();
    await user.type(await screen.findByLabelText("Draft note"), "Keep this inspection note");
    await user.selectOptions(screen.getByRole("combobox", { name: "Main Line item" }), "scope-b");
    await user.click(screen.getByRole("button", { name: "Keep editing" }));
    expect(screen.getByLabelText("Selected occurrence")).toHaveTextContent("scope-a");
    await user.selectOptions(screen.getByRole("combobox", { name: "Main Line item" }), "scope-b");
    await user.click(screen.getByRole("button", { name: "Discard and continue" }));
    await waitFor(() => expect(screen.getByLabelText("Selected occurrence")).toHaveTextContent("scope-b"));
    expect(screen.getByLabelText("Draft note")).toHaveValue("");
    await user.type(screen.getByLabelText("Draft note"), "Bedroom note");
    act(() => { void router.navigate(-1); });
    expect(await screen.findByRole("alertdialog")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Discard and continue" }));
    await waitFor(() => expect(screen.getByLabelText("Selected occurrence")).toHaveTextContent("scope-a"));
  });
  it("prevents abandoning pending saves/uploads", async () => {
    setup({ entry: "?basket=basket-a&scope=scope-a" }); const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Begin save" }));
    await user.selectOptions(screen.getByRole("combobox", { name: "Main Line item" }), "scope-b");
    expect(screen.getByRole("alertdialog")).toHaveTextContent("still running");
    expect(screen.queryByRole("button", { name: "Discard and continue" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Keep editing" }));
    expect(screen.getByLabelText("Selected occurrence")).toHaveTextContent("scope-a");
  });
  it("loads separate schedules and never renders another item's schedule during switching", async () => {
    const { reads } = setup({ entry: "?basket=basket-a&scope=scope-a", workspace: true }); const user = userEvent.setup();
    await screen.findByRole("option", { name: "Royal Emulsion · Bedroom" });
    await user.click(screen.getByText("Inspection schedule and visits").closest("summary")!);
    await waitFor(() => expect(screen.getByRole("combobox", { name: "Inspection interval" })).toHaveValue("2"));
    await user.selectOptions(screen.getByRole("combobox", { name: "Main Line item" }), "scope-b");
    await waitFor(() => expect(screen.getByRole("combobox", { name: "Inspection interval" })).toHaveValue("3"));
    expect(reads).toContain("scope-a"); expect(reads).toContain("scope-b"); expect(reads).not.toContain("project");
  });
  it("ignores a late response from the previously selected item", async () => {
    const { fixture } = setup({ entry: "?basket=basket-a&scope=scope-a", workspace: true }); const user = userEvent.setup();
    let release!: () => void; const held = new Promise<void>(resolve => { release = resolve; }); let requestedA = false;
    server.use(http.get(`${path}/inspections`, async ({ request }) => {
      const id = new URL(request.url).searchParams.get("scopeId");
      if (id === "scope-a") { requestedA = true; await held; }
      return HttpResponse.json({ data: { ...fixture.inspections, scope: scopes.find(item => item.id === id), visits: [], total: 0, history: [], plan: null, allowedActions: ["configure_schedule"], ownerChoices: [{ id: "pm-a", name: "PM owner" }], schedule: { id: `schedule-${id}`, version: 1, intervalDays: id === "scope-a" ? 2 : 3, ownerId: "pm-a", timezone: "Asia/Kolkata", state: "pending_issue", nextTask: null, latestVisitId: null } } });
    }));
    await screen.findByRole("option", { name: "Royal Emulsion · Bedroom" });
    await user.click(screen.getByText("Inspection schedule and visits").closest("summary")!);
    await waitFor(() => expect(requestedA).toBe(true));
    await user.selectOptions(screen.getByRole("combobox", { name: "Main Line item" }), "scope-b");
    await waitFor(() => expect(screen.getByRole("combobox", { name: "Inspection interval" })).toHaveValue("3"));
    await act(async () => { release(); await held; });
    expect(screen.getByRole("combobox", { name: "Inspection interval" })).toHaveValue("3");
  });
  it("rejects a response labelled for another Main Line", async () => {
    const { fixture } = setup({ entry: "?basket=basket-a&scope=scope-a", workspace: true }); const user = userEvent.setup();
    server.use(http.get(`${path}/inspections`, () => HttpResponse.json({ data: { ...fixture.inspections, scope: scopes[1] } })));
    await screen.findByRole("option", { name: "Royal Emulsion · Bedroom" });
    await user.click(screen.getByText("Inspection schedule and visits").closest("summary")!);
    expect(await screen.findByText(/returned records do not match this Main Line/, {}, { timeout: 4000 })).toBeVisible();
    expect(screen.queryByRole("combobox", { name: "Inspection interval" })).not.toBeInTheDocument();
  });
  it.each([390, 1440])("has accessible context and schedule controls at width %i", async width => {
    const original = window.innerWidth; Object.defineProperty(window, "innerWidth", { configurable: true, value: width });
    try {
      const view = setup({ entry: "?basket=basket-a&scope=scope-a", workspace: true }); const user = userEvent.setup();
      await screen.findByRole("option", { name: "Royal Emulsion · Bedroom" });
      await user.click(screen.getByText("Inspection schedule and visits").closest("summary")!);
      await screen.findByRole("combobox", { name: "Inspection interval" });
      const results = await axe.run(view.container, { rules: { "color-contrast": { enabled: false } } });
      expect(results.violations).toEqual([]);
    } finally { Object.defineProperty(window, "innerWidth", { configurable: true, value: original }); }
  });

});
