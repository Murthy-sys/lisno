import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { http, HttpResponse } from "msw";
import { beforeEach, expect, it, vi } from "vitest";
import { renderWithQuery } from "../../test/render";
import { server } from "../../test/server";
import { executionFixture } from "../execution/executionTestFixtures";
import { VendorProjectDetailPage } from "./VendorProjectDetailPage";
const auth = vi.hoisted(() => ({ permissions: ["procurement.vendor_work.read", "execution.tracker.read"] }));
vi.mock("../../auth/AuthProvider", () => ({ useAuth: () => ({ user: { id: "actor", vendorId: "vendor-one", role: "vendor" }, authorization: { role: "vendor", permissions: auth.permissions } }) }));
vi.mock("../execution/ExecutionDetailPanel", () => ({ ExecutionDetailPanel: ({ assignmentId, expectedProjectId, vendor, contextUnavailable, onClose }: { assignmentId: string; expectedProjectId: string; vendor: boolean; contextUnavailable?: boolean; onClose: () => void }) => { const client = useQueryClient(); return <div role="dialog" aria-label="Work detail"><p>{assignmentId} / {expectedProjectId} / {String(vendor)}</p><input aria-label="Draft note" /><button disabled={contextUnavailable} onClick={() => void client.invalidateQueries({ queryKey: ["execution"] })}>Save mocked update</button><button onClick={onClose}>Close work</button></div>; } }));
const project = { projectId: "project-one", projectName: "Oak home", projectNumber: "LISNO001", workCount: 1, counts: { total: 1, open: 1, missing: 0, blocked: 0, overdue: 0, awaitingVerification: 0, verified: 0, clientAccepted: 0, setupRequired: 0 } };
let work = structuredClone(executionFixture);
let queries: URL[];
beforeEach(() => {
  auth.permissions = ["procurement.vendor_work.read", "execution.tracker.read"]; queries = []; work = { ...structuredClone(executionFixture), vendorId: "vendor-one", projectId: "project-one" };
  server.use(http.get("/api/v1/vendor/projects/project-one", ({ request }) => { queries.push(new URL(request.url)); return HttpResponse.json({ data: { project, items: [work], total: 1, limit: 20, offset: 0 } }); }));
});
function view() { return <MemoryRouter initialEntries={["/vendor/projects/project-one"]}><Routes><Route path="/vendor/projects/:projectId" element={<VendorProjectDetailPage />} /></Routes></MemoryRouter>; }
it("reuses vendor work details with explicit project context", async () => {
  const user = userEvent.setup(); renderWithQuery(view());
  await screen.findByRole("heading", { name: "Oak home" });
  expect(screen.getByRole("heading", { name: "Your work (1)" })).toBeVisible();
  expect(screen.getByText(`Order: ${work.orderNumber}`)).toBeVisible();
  expect(screen.getByText(`Reported progress: ${work.progress}%`)).toBeVisible();
  await user.click(screen.getByRole("button", { name: /: Oak wall panelling/ }));
  expect(screen.getByRole("dialog", { name: "Work detail" })).toHaveTextContent("work-one / project-one / true");
  expect(screen.queryByText("Project coordination")).not.toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Back to All Projects" })).toHaveAttribute("href", "/vendor/projects");
  await user.click(screen.getByRole("button", { name: "Close work" })); expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
});
it.each(["project", "vendor"])("rejects a mismatched %s assignment before displaying content", async kind => {
  work = { ...work, ...(kind === "project" ? { projectId: "another-project" } : { vendorId: "another-vendor" }) };
  renderWithQuery(view()); expect(await screen.findByText("This project is not available to your account.")).toBeVisible(); expect(screen.queryByText("Oak wall panelling")).not.toBeInTheDocument();
});
it("rejects a project identity mismatch", async () => {
  server.use(http.get("/api/v1/vendor/projects/project-one", () => HttpResponse.json({ data: { project: { ...project, projectId: "other" }, items: [], total: 0, limit: 20, offset: 0 } })));
  renderWithQuery(view()); expect(await screen.findByText("This project is not available to your account.")).toBeVisible(); expect(screen.queryByRole("heading", { name: "Oak home" })).not.toBeInTheDocument();
});
it("refreshes project data through existing execution-root invalidation", async () => {
  const user = userEvent.setup(); renderWithQuery(view()); await screen.findByRole("heading", { name: "Oak home" });
  await user.click(screen.getByRole("button", { name: /: Oak wall panelling/ }));
  await user.click(screen.getByRole("button", { name: "Save mocked update" }));
  await waitFor(() => expect(queries.length).toBeGreaterThan(1));
});
it("sends work filters to the scoped project endpoint", async () => {
  const user = userEvent.setup(); renderWithQuery(view()); await screen.findByRole("heading", { name: "Oak home" });
  await user.type(screen.getByRole("searchbox", { name: "Search your work" }), "Kitchen");
  await waitFor(() => expect(queries.at(-1)?.searchParams.get("q")).toBe("Kitchen"));
  expect(queries.at(-1)?.pathname).toBe("/api/v1/vendor/projects/project-one");
});
it("removes work actions after a failed refresh", async () => {
  const user = userEvent.setup(); renderWithQuery(view()); await screen.findByRole("heading", { name: "Oak home" });
  server.use(http.get("/api/v1/vendor/projects/project-one", () => HttpResponse.json({ error: { code: "UNAVAILABLE", message: "Unavailable" } }, { status: 503 })));
  await user.click(screen.getByRole("button", { name: "Refresh project" }));
  expect(await screen.findByText(/Project work could not be refreshed/)).toBeVisible(); expect(screen.queryByRole("button", { name: /: Oak wall panelling/ })).not.toBeInTheDocument();
});
it("does not query without read access", () => {
  auth.permissions = []; renderWithQuery(view()); expect(screen.getByText("This project is not available to your account.")).toBeVisible(); expect(queries).toHaveLength(0);
});

it("preserves an open draft while blocking actions after project refresh fails", async () => {
  const user = userEvent.setup(); renderWithQuery(view()); await screen.findByRole("heading", { name: "Oak home" });
  await user.click(screen.getByRole("button", { name: /: Oak wall panelling/ }));
  await user.type(screen.getByRole("textbox", { name: "Draft note" }), "Keep my note");
  server.use(http.get("/api/v1/vendor/projects/project-one", () => HttpResponse.json({ error: { code: "UNAVAILABLE", message: "Unavailable" } }, { status: 503 })));
  await user.click(screen.getByRole("button", { name: "Refresh project" }));
  await screen.findByText(/Project work could not be refreshed/);
  expect(screen.getByRole("textbox", { name: "Draft note" })).toHaveValue("Keep my note");
  expect(screen.getByRole("button", { name: "Save mocked update" })).toBeDisabled();
});

it("retains work filters when its section is collapsed and reopened", async () => {
  const user = userEvent.setup(); renderWithQuery(view()); await screen.findByRole("heading", { name: "Oak home" });
  const trigger = screen.getByRole("heading", { name: "Your work (1)" }).closest("summary")!;
  const section = trigger.closest("details")!;
  expect(section).toHaveAttribute("open");
  await user.type(screen.getByRole("searchbox", { name: "Search your work" }), "Kitchen");
  await user.selectOptions(screen.getByRole("combobox", { name: "Execution status" }), "in_progress");
  await waitFor(() => expect(queries.at(-1)?.searchParams.get("status")).toBe("in_progress"));
  await user.click(trigger);
  expect(section).not.toHaveAttribute("open");
  expect(screen.getByLabelText("Search your work")).toHaveValue("Kitchen");
  await user.click(trigger);
  expect(section).toHaveAttribute("open");
  expect(screen.getByRole("searchbox", { name: "Search your work" })).toHaveValue("Kitchen");
  expect(screen.getByRole("combobox", { name: "Execution status" })).toHaveValue("in_progress");
});

it("keeps the selected work draft outside the collapsible project section", async () => {
  const user = userEvent.setup(); renderWithQuery(view()); await screen.findByRole("heading", { name: "Oak home" });
  const section = screen.getByRole("heading", { name: "Your work (1)" }).closest("details")!;
  await user.click(screen.getByRole("button", { name: /: Oak wall panelling/ }));
  const dialog = screen.getByRole("dialog", { name: "Work detail" });
  expect(section.contains(dialog)).toBe(false);
  await user.type(screen.getByRole("textbox", { name: "Draft note" }), "Retain this draft");
  await user.click(section.querySelector("summary")!);
  expect(section).not.toHaveAttribute("open");
  expect(dialog).toBeVisible();
  expect(screen.getByRole("textbox", { name: "Draft note" })).toHaveValue("Retain this draft");
});
