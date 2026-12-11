import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, MemoryRouter, RouterProvider } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, apiClient } from "../../api/client";
import { authorizationFor } from "../../test/authFixtures";
import { SalesHandoffTasks, salesHandoffTaskKey, type SalesHandoffTask } from "./SalesHandoffTasks";
const auth = { user: { id: "sales-1", role: "estimator_sales" }, authorization: authorizationFor("estimator_sales") };
vi.mock("../../auth/AuthProvider", () => ({ useAuth: () => auth }));
const task: SalesHandoffTask = { estimateId: "estimate-1", leadId: "lead-1", projectId: "project-1", projectName: "Oak House", clientName: "Client A", version: 0, status: "not_started", readOnly: false };
const second: SalesHandoffTask = { ...task, estimateId: "estimate-2", leadId: "lead-2", projectId: null, projectName: "Cedar House", clientName: "Client B", status: "acknowledged", readOnly: true };
const handoff = { version: 0, answers: {}, groupsCreated: false, header: { projectId: "project-1", leadId: "lead-1", clientName: "Client A", salesOwner: "Sales", designer: null, createdAt: "2026-12-03T08:00:00Z" }, salesAcknowledgement: null, designerAcknowledgement: null, canEdit: true, canAcknowledge: true };
function setup(items = [task, second], total = items.length) {
  const get = vi.spyOn(apiClient, "get").mockImplementation(async path => {
    if (path.startsWith("/sales-design-handoffs")) return { items, total, offset: 0, limit: 25 } as never;
    return handoff as never;
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const view = render(<MemoryRouter><QueryClientProvider client={client}><SalesHandoffTasks /></QueryClientProvider></MemoryRouter>);
  return { ...view, get, client, user: userEvent.setup() };
}
beforeEach(() => { auth.authorization = authorizationFor("estimator_sales"); });
afterEach(() => vi.restoreAllMocks());

describe("Sales handoff tasks", () => {
  it("lists authoritative statuses and opens the exact independent estimate context", async () => {
    const { get, user } = setup();
    expect(await screen.findByText("Oak House")).toBeVisible();
    expect(screen.getByText("Acknowledged by Sales and Designer")).toBeVisible();
    expect(screen.getByText("Read only")).toBeVisible();
    const table = screen.getByRole("table", { name: "Handover tasks" });
    expect(within(table).getAllByRole("columnheader").map(cell => cell.textContent)).toEqual(["Project", "Client", "Status", "Action"]);
    expect(table).not.toHaveTextContent("project-1");
    expect(table).not.toHaveTextContent("lead-1");
    expect(table).not.toHaveTextContent("estimate-1");
    expect(screen.getByText(/Awaiting project creation/)).toBeVisible();
    expect(get).toHaveBeenCalledTimes(1);
    get.mockImplementation(async path => path.startsWith("/estimates/estimate-2/") ? { ...handoff, header: { ...handoff.header, projectId: null, leadId: "lead-2" }, canEdit: false, canAcknowledge: false } as never : handoff as never);
    await user.click(screen.getByRole("button", { name: /Open handoff for Cedar/ }));
    const panel = await screen.findByRole("dialog", { name: "Sales to Design handoff" });
    expect(await within(panel).findByText("lead-2")).toBeVisible();
    expect(get).toHaveBeenLastCalledWith("/estimates/estimate-2/sales-design-handoff", expect.anything());
    expect(within(panel).queryByRole("combobox")).not.toBeInTheDocument();
  });
  it("keeps duplicate project names tied to their distinct estimate IDs", async () => {
    const { user, get } = setup([task, { ...second, projectName: task.projectName, clientName: task.clientName }]);
    const buttons = await screen.findAllByRole("button", { name: /Open handoff for Oak/ });
    expect(buttons).toHaveLength(2);
    get.mockResolvedValue({ ...handoff, header: { ...handoff.header, projectId: null, leadId: second.leadId } });
    await user.click(buttons[1]);
    await screen.findByRole("combobox", { name: "Family type" });
    expect(get).toHaveBeenLastCalledWith("/estimates/estimate-2/sales-design-handoff", expect.anything());
  });
  it("retains stale rows but disables opening while a failed refresh needs retry", async () => {
    const { client, get } = setup();
    await screen.findByText("Oak House");
    get.mockRejectedValueOnce(new Error("offline"));
    await act(async () => { await client.invalidateQueries({ queryKey: salesHandoffTaskKey }); });
    expect(await screen.findByRole("alert")).toHaveTextContent("Refresh before opening a task.");
    expect(screen.getByText("Oak House")).toBeVisible();
    expect(screen.getByRole("button", { name: /Open handoff for Oak/ })).toBeDisabled();
  });
  it("guards dirty Escape and unloading, blocks close while saving, then refreshes tasks", async () => {
    const { user, get } = setup();
    let resolve!: (value: unknown) => void;
    vi.spyOn(apiClient, "put").mockImplementation(() => new Promise(done => { resolve = done; }) as never);
    const trigger = await screen.findByRole("button", { name: /Open handoff for Oak/ });
    await user.click(trigger);
    await user.selectOptions(await screen.findByRole("combobox", { name: "Family type" }), "Couple");
    const unload = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(unload); expect(unload.defaultPrevented).toBe(true);
    await user.keyboard("{Escape}");
    expect(await screen.findByRole("alertdialog", { name: "Discard unsaved changes?" })).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Keep editing" }));
    await user.click(screen.getByRole("button", { name: "Save handoff draft" }));
    screen.getAllByRole("button", { name: "Close sales to design handoff" }).forEach(button => expect(button).toBeDisabled());
    await act(async () => resolve({ ...handoff, version: 1, answers: { family_type: "Couple" } }));
    await screen.findByText("Handoff draft saved.");
    await waitFor(() => expect(get.mock.calls.filter(([path]) => path.startsWith("/sales-design-handoffs"))).toHaveLength(2));
    const savedUnload = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(savedUnload); expect(savedUnload.defaultPrevented).toBe(false);
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    await waitFor(() => expect(trigger).toHaveFocus());
  });
  it("supports pagination, retry, and empty results without checklist reads", async () => {
    const { user, get } = setup([task], 26);
    await user.click(await screen.findByRole("button", { name: "Next handoff tasks" }));
    expect(get).toHaveBeenLastCalledWith("/sales-design-handoffs?limit=25&offset=25", expect.anything());
    get.mockRejectedValueOnce(new Error("offline"));
    await user.click(screen.getByRole("button", { name: "Previous handoff tasks" }));
    await screen.findByRole("alert");
    get.mockResolvedValue({ items: [], total: 0, offset: 0, limit: 25 });
    await user.click(screen.getByRole("button", { name: "Retry handoff tasks" }));
    expect(await screen.findByText("No handoff tasks are assigned to you.")).toBeVisible();
  });
  it("hides cached task context on denied refresh and removes unload protection", async () => {
    const { client, user, get } = setup();
    await user.click(await screen.findByRole("button", { name: /Open handoff for Oak/ }));
    await user.selectOptions(await screen.findByRole("combobox", { name: "Family type" }), "Couple");
    get.mockRejectedValue(new ApiError(403, "FORBIDDEN", "Denied"));
    await act(async () => { await client.invalidateQueries({ queryKey: salesHandoffTaskKey }); });
    expect(await screen.findByText("Handoff tasks are unavailable.")).toBeVisible();
    expect(screen.queryByText("Oak House")).not.toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    const unload = new Event("beforeunload", { cancelable: true }); window.dispatchEvent(unload); expect(unload.defaultPrevented).toBe(false);
  });
  it("guards route navigation until the user discards handoff changes", async () => {
    vi.spyOn(apiClient, "get").mockImplementation(async path => path.startsWith("/sales-design-handoffs")
      ? { items: [task], total: 1, limit: 25, offset: 0 } as never : handoff as never);
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const router = createMemoryRouter([{ path: "/", element: <SalesHandoffTasks /> }, { path: "/other", element: <p>Another page</p> }]);
    render(<QueryClientProvider client={client}><RouterProvider router={router} /></QueryClientProvider>);
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: /Open handoff for Oak/ }));
    await user.selectOptions(await screen.findByRole("combobox", { name: "Family type" }), "Couple");
    await act(async () => { await router.navigate("/other"); });
    expect(await screen.findByRole("alertdialog", { name: "Leave handoff?" })).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Keep editing handoff" }));
    expect(screen.getByRole("combobox", { name: "Family type" })).toHaveValue("Couple");
    await act(async () => { await router.navigate("/other"); });
    await user.click(await screen.findByRole("button", { name: "Discard and leave" }));
    expect(await screen.findByText("Another page")).toBeVisible();
  });
  it("does not request tasks without the estimate read permission", () => {
    auth.authorization = authorizationFor("estimator_sales", []);
    const { get } = setup();
    expect(screen.queryByRole("heading", { name: "Sales to Design handoff" })).not.toBeInTheDocument(); expect(get).not.toHaveBeenCalled();
  });
});
