import { useState } from "react";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { http, HttpResponse } from "msw";
import { beforeEach, expect, it, vi } from "vitest";
import { renderWithQuery } from "../../test/render";
import { server } from "../../test/server";
import { VendorProjectsPage } from "./VendorProjectsPage";
const auth = vi.hoisted(() => ({ vendorId: "vendor-one", permissions: ["procurement.vendor_work.read", "execution.tracker.read"] }));
vi.mock("../../auth/AuthProvider", () => ({ useAuth: () => ({ user: { id: "actor", vendorId: auth.vendorId, role: "vendor" }, authorization: { role: "vendor", permissions: auth.permissions } }) }));
const project = { projectId: "project-one", projectName: "Oak home", projectNumber: "LISNO001", workCount: 3, counts: { total: 3, open: 2, missing: 0, blocked: 0, overdue: 0, awaitingVerification: 1, verified: 1, clientAccepted: 0, setupRequired: 0 } };
let requests: URL[];
beforeEach(() => {
  auth.vendorId = "vendor-one"; auth.permissions = ["procurement.vendor_work.read", "execution.tracker.read"]; requests = [];
  server.use(http.get("/api/v1/vendor/projects", ({ request }) => { requests.push(new URL(request.url)); return HttpResponse.json({ data: { items: [project], total: 1, limit: 20, offset: 0 } }); }));
});
const view = () => <MemoryRouter><VendorProjectsPage /></MemoryRouter>;
it("renders vendor-scoped project counts and a dedicated detail link", async () => {
  renderWithQuery(view());
  expect(await screen.findByText("Oak home")).toBeVisible();
  expect(screen.getByText("3 Main Lines")).toBeVisible();
  expect(screen.getByRole("link", { name: "View Details: Oak home" })).toHaveAttribute("href", "/vendor/projects/project-one");
  expect(screen.queryByText("Project notices")).not.toBeInTheDocument();
  expect(screen.queryByText("Payments")).not.toBeInTheDocument();
});
it("uses server pagination and resets offset for search and active-work filters", async () => {
  server.use(http.get("/api/v1/vendor/projects", ({ request }) => { const url = new URL(request.url); requests.push(url); const offset = Number(url.searchParams.get("offset")); return HttpResponse.json({ data: { items: [{ ...project, projectName: offset ? "Second page" : "First page" }], total: 21, limit: 20, offset } }); }));
  const user = userEvent.setup(); renderWithQuery(view()); await screen.findByText("First page");
  await user.click(screen.getByRole("button", { name: "Next projects" })); await screen.findByText("Second page");
  await user.type(screen.getByRole("searchbox", { name: "Search projects" }), "Oak");
  await waitFor(() => expect(requests.at(-1)?.searchParams.get("q")).toBe("Oak"));
  expect(requests.at(-1)?.searchParams.get("offset")).toBe("0");
  await user.selectOptions(screen.getByRole("combobox", { name: "Show" }), "active");
  await waitFor(() => expect(requests.at(-1)?.searchParams.get("activity")).toBe("active"));
});
it("does not query without both vendor permissions", () => {
  auth.permissions = ["procurement.vendor_work.read"]; renderWithQuery(view());
  expect(screen.getByText("You do not have access to vendor projects.")).toBeVisible(); expect(requests).toHaveLength(0);
});
it("hides prior project links after a denied refresh", async () => {
  const user = userEvent.setup(); renderWithQuery(view()); await screen.findByText("Oak home");
  server.use(http.get("/api/v1/vendor/projects", () => HttpResponse.json({ error: { code: "DENIED", message: "Denied" } }, { status: 403 })));
  await user.click(screen.getByRole("button", { name: "Refresh projects" }));
  expect(await screen.findByText(/Your projects are unavailable/)).toBeVisible(); expect(screen.queryByText("Oak home")).not.toBeInTheDocument();
});
it("shows empty results without inventing work", async () => {
  server.use(http.get("/api/v1/vendor/projects", () => HttpResponse.json({ data: { items: [], total: 0, limit: 20, offset: 0 } })));
  renderWithQuery(view()); expect(await screen.findByText("No assigned projects yet.")).toBeVisible(); expect(screen.getByText("Page 0 of 0")).toBeVisible();
});
it("does not retain projects when vendor identity changes", async () => {
  function IdentitySwitch() { const [, update] = useState(0); return <><button onClick={() => { auth.vendorId = "vendor-two"; update(1); }}>Switch identity</button>{view()}</>; }
  const user = userEvent.setup(); renderWithQuery(<IdentitySwitch />); await screen.findByText("Oak home");
  server.use(http.get("/api/v1/vendor/projects", () => HttpResponse.json({ data: { items: [], total: 0, limit: 20, offset: 0 } })));
  await user.click(screen.getByRole("button", { name: "Switch identity" }));
  expect(screen.queryByText("Oak home")).not.toBeInTheDocument(); await screen.findByText("No assigned projects yet.");
});

it("starts expanded and retains project filters through collapse and reopen", async () => {
  const user = userEvent.setup(); renderWithQuery(view()); await screen.findByText("Oak home");
  const trigger = screen.getByText("Project List").closest("summary")!;
  const section = trigger.closest("details")!;
  expect(section).toHaveAttribute("open");
  await user.type(screen.getByRole("searchbox", { name: "Search projects" }), "Oak");
  await user.selectOptions(screen.getByRole("combobox", { name: "Show" }), "active");
  await waitFor(() => expect(requests.at(-1)?.searchParams.get("activity")).toBe("active"));
  await user.click(trigger);
  expect(section).not.toHaveAttribute("open");
  expect(screen.getByLabelText("Search projects")).toHaveValue("Oak");
  await user.click(trigger);
  expect(section).toHaveAttribute("open");
  expect(screen.getByRole("searchbox", { name: "Search projects" })).toHaveValue("Oak");
  expect(screen.getByRole("combobox", { name: "Show" })).toHaveValue("active");
});

it("distinguishes an unavailable section count from a loaded zero", async () => {
  const user = userEvent.setup();
  server.use(http.get("/api/v1/vendor/projects", () => HttpResponse.json({ data: { items: [], total: 0, limit: 20, offset: 0 } })));
  renderWithQuery(view());
  expect(screen.getByText("Loading", { exact: true })).toBeVisible();
  expect(await screen.findByText("0 Projects", { exact: true })).toBeVisible();
  server.use(http.get("/api/v1/vendor/projects", () => HttpResponse.json({ error: { code: "UNAVAILABLE", message: "Unavailable" } }, { status: 503 })));
  await user.click(screen.getByRole("button", { name: "Refresh projects" }));
  expect(await screen.findByText("Unavailable", { exact: true })).toBeVisible();
  expect(screen.queryByText("0 Projects", { exact: true })).not.toBeInTheDocument();
});
