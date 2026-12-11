import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { apiClient } from "../../api/client";
import { authorizationFor } from "../../test/authFixtures";
import { LeadDashboard } from "./LeadDashboard";

const auth = { status: "authenticated", user: { id: "sales-1", role: "estimator_sales" }, authorization: authorizationFor("estimator_sales") };
vi.mock("../../auth/AuthProvider", () => ({ useAuth: () => auth }));
const task = { estimateId: "estimate-handoff", leadId: "lead-handoff", projectId: "project-handoff", projectName: "Oak House", clientName: "Client A", version: 0, status: "not_started", readOnly: false };
const handoff = { version: 0, answers: {}, groupsCreated: false, header: { projectId: "project-handoff", leadId: "lead-handoff", clientName: "Client A", salesOwner: "Sales", designer: null, createdAt: "2026-12-03T08:00:00Z" }, salesAcknowledgement: null, designerAcknowledgement: null, canEdit: true, canAcknowledge: true };
function setup(path = "/estimator-sales") {
  const get = vi.spyOn(apiClient, "get").mockImplementation(async path => {
    if (path.startsWith("/sales-design-handoffs?")) return { items: [task], total: 1, limit: 25, offset: 0 } as never;
    if (path.includes("/sales-design-handoff")) return handoff as never;
    if (path.startsWith("/leads?")) return { items: [], pagination: { limit: 20, offset: 0, total: 0, hasMore: false } } as never;
    return [] as never;
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const router = createMemoryRouter([{ path: "/estimator-sales", element: <LeadDashboard /> }], { initialEntries: [path] });
  render(<QueryClientProvider client={client}><RouterProvider router={router} /></QueryClientProvider>);
  return { router, get, user: userEvent.setup() };
}
beforeEach(() => { auth.user.role = "estimator_sales"; auth.authorization = authorizationFor("estimator_sales"); });

describe("Lead workspace handover navigation", () => {
  it("keeps Leads as default, lazily loads handovers and preserves filters and unrelated query parameters", async () => {
    const { router, get, user } = setup("/estimator-sales?context=saved");
    expect(screen.getByRole("tab", { name: "Leads" })).toHaveAttribute("aria-selected", "true");
    await user.type(await screen.findByRole("searchbox", { name: "Search leads" }), "Oak");
    await user.click(screen.getByRole("button", { name: "Won" }));
    expect(get.mock.calls.some(([path]) => path.startsWith("/sales-design-handoffs?"))).toBe(false);
    expect(screen.getByRole("heading", { name: "Estimate revision approvals" })).toBeVisible();
    await user.click(screen.getByRole("tab", { name: "Handover Tasks" }));
    expect(await screen.findByText("Oak House")).toBeVisible();
    expect(new URLSearchParams(router.state.location.search).get("context")).toBe("saved");
    expect(new URLSearchParams(router.state.location.search).get("tab")).toBe("handover");
    expect(screen.queryByRole("heading", { name: "Estimate revision approvals" })).not.toBeInTheDocument();
    expect(screen.getByRole("tabpanel", { name: "Handover Tasks" })).toBeVisible();
    await act(async () => { await router.navigate(-1); });
    expect(screen.getByRole("searchbox", { name: "Search leads" })).toHaveValue("Oak");
    expect(screen.getByRole("button", { name: "Won" })).toHaveAttribute("aria-pressed", "true");
    await act(async () => { await router.navigate(1); });
    expect(await screen.findByText("Oak House")).toBeVisible();
  });

  it("supports a direct handover link and manual keyboard tab activation", async () => {
    const { router, user } = setup("/estimator-sales?tab=handover");
    expect(await screen.findByText("Oak House")).toBeVisible();
    const tasks = screen.getByRole("tab", { name: "Handover Tasks" });
    tasks.focus();
    await user.keyboard("{ArrowLeft}");
    expect(screen.getByRole("tab", { name: "Leads" })).toHaveFocus();
    expect(tasks).toHaveAttribute("aria-selected", "true");
    await user.keyboard("{Enter}");
    expect(router.state.location.search).toBe("");
    await user.keyboard("{End}");
    expect(tasks).toHaveFocus();
    await user.keyboard(" ");
    expect(tasks).toHaveAttribute("aria-selected", "true");
    await user.keyboard("{Home}");
    expect(screen.getByRole("tab", { name: "Leads" })).toHaveFocus();
  });

  it.each(["invalid", "no-grant", "other-role"])("falls back to Leads for %s without fetching handovers", async kind => {
    if (kind === "no-grant") auth.authorization = authorizationFor("estimator_sales", []);
    if (kind === "other-role") auth.user.role = "designer";
    const { get } = setup(`/estimator-sales?tab=${kind === "invalid" ? "unknown" : "handover"}`);
    expect(await screen.findByRole("searchbox", { name: "Search leads" })).toBeVisible();
    expect(get.mock.calls.some(([path]) => path.startsWith("/sales-design-handoffs?"))).toBe(false);
    if (kind !== "invalid") expect(screen.queryByRole("tab", { name: "Handover Tasks" })).not.toBeInTheDocument();
  });

  it("protects dirty handoffs during tab changes and history navigation", async () => {
    const { router, user } = setup();
    await user.click(screen.getByRole("tab", { name: "Handover Tasks" }));
    await user.click(await screen.findByRole("button", { name: /Open handoff for Oak/ }));
    await user.selectOptions(await screen.findByRole("combobox", { name: "Family type" }), "Couple");
    // ContextPanel traps keyboard focus; router navigation also covers browser Back.
    await act(async () => { await router.navigate("?context=kept"); });
    expect(await screen.findByRole("alertdialog", { name: "Leave handoff?" })).toBeVisible();
    expect(router.state.location.search).toBe("?tab=handover");
    await user.click(screen.getByRole("button", { name: "Keep editing handoff" }));
    expect(screen.getByRole("combobox", { name: "Family type" })).toHaveValue("Couple");
    await act(async () => { await router.navigate(-1); });
    await user.click(await screen.findByRole("button", { name: "Discard and leave" }));
    await waitFor(() => expect(router.state.location.search).toBe(""));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByRole("tabpanel", { name: "Leads" })).toBeVisible();
  });

  it("blocks navigation while a handoff is being saved, then retains the saved workflow", async () => {
    const { router, user } = setup("/estimator-sales?tab=handover");
    let finish!: (value: unknown) => void;
    vi.spyOn(apiClient, "put").mockImplementation(() => new Promise(resolve => { finish = resolve; }) as never);
    await user.click(await screen.findByRole("button", { name: /Open handoff for Oak/ }));
    await user.selectOptions(await screen.findByRole("combobox", { name: "Family type" }), "Couple");
    await user.click(screen.getByRole("button", { name: "Save handoff draft" }));
    await act(async () => { await router.navigate("/estimator-sales"); });
    const dialog = await screen.findByRole("alertdialog", { name: "Leave handoff?" });
    expect(within(dialog).getByRole("button", { name: "Discard and leave" })).toBeDisabled();
    expect(router.state.location.search).toBe("?tab=handover");
    await user.click(within(dialog).getByRole("button", { name: "Keep editing handoff" }));
    await act(async () => { finish({ ...handoff, version: 1, answers: { family_type: "Couple" } }); });
    expect(await screen.findByText("Handoff draft saved.")).toBeVisible();
    await user.keyboard("{Escape}");
    await user.click(screen.getByRole("tab", { name: "Leads" }));
    expect(router.state.location.search).toBe("");
  });
});
