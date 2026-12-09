import { useState } from "react";
import userEvent from "@testing-library/user-event";
import { act, screen } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { beforeEach, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import { renderWithQuery } from "../../test/render";
import { server } from "../../test/server";
import { executionFixture } from "./executionTestFixtures";
import { ExecutionDetailPanel } from "./ExecutionDetailPanel";

vi.mock("../../auth/AuthProvider", () => ({ useAuth: () => ({ user: { id: "vendor-user", vendorId: "vendor-one", role: "vendor" }, authorization: { role: "vendor", permissions: ["procurement.vendor_work.read"] } }) }));
vi.mock("../project-status/ProjectStatusButton", () => ({ ProjectStatusButton: () => <button>Broad project status</button> }));
let requests: URL[];
beforeEach(() => { requests = []; });
it("passes project scope to the server and omits broad project status", async () => {
  server.use(http.get("/api/v1/execution/work/work-one", ({ request }) => {
    requests.push(new URL(request.url));
    return HttpResponse.json({ data: { ...executionFixture, allowedActions: [] } });
  }));
  renderWithQuery(<MemoryRouter><ExecutionDetailPanel assignmentId="work-one" vendor expectedProjectId="project-one" onClose={() => {}} /></MemoryRouter>);
  expect(await screen.findByRole("dialog", { name: "Oak wall panelling" })).toBeVisible();
  expect(requests[0].searchParams.get("projectId")).toBe("project-one");
  expect(screen.queryByRole("button", { name: "Broad project status" })).not.toBeInTheDocument();
});
it("does not render an assignment returned for a different project", async () => {
  server.use(http.get("/api/v1/execution/work/work-one", () => HttpResponse.json({ data: { ...executionFixture, projectId: "other-project", itemName: "Foreign project work" } })));
  renderWithQuery(<MemoryRouter><ExecutionDetailPanel assignmentId="work-one" vendor expectedProjectId="project-one" onClose={() => {}} /></MemoryRouter>);
  expect(await screen.findByText("You no longer have access to this assignment.")).toBeVisible();
  expect(screen.queryByText("Foreign project work")).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Broad project status" })).not.toBeInTheDocument();
});

it("preserves an actual work draft and blocks saving while project context is unavailable", async () => {
  server.use(http.get("/api/v1/execution/work/work-one", () => HttpResponse.json({ data: executionFixture })));
  let markUnavailable: (value: boolean) => void = () => {};
  function Harness() {
    const [unavailable, setUnavailable] = useState(false);
    markUnavailable = setUnavailable;
    return <ExecutionDetailPanel assignmentId="work-one" vendor expectedProjectId="project-one" contextUnavailable={unavailable} onClose={() => {}} />;
  }
  renderWithQuery(<MemoryRouter><Harness /></MemoryRouter>);
  const note = await screen.findByRole("textbox", { name: "Progress note (optional)" });
  await userEvent.setup().type(note, "Keep my project work draft");
  act(() => markUnavailable(true));
  expect(note).toHaveValue("Keep my project work draft");
  expect(screen.getByRole("button", { name: "Save update" })).toBeDisabled();
  expect(screen.getByText("Refresh failed. This assignment may be out of date.")).toBeVisible();
  act(() => markUnavailable(false));
  expect(note).toHaveValue("Keep my project work draft");
});

it("offers date changes before work details and returns to the update form on cancel", async () => {
  server.use(http.get("/api/v1/execution/work/work-one", () => HttpResponse.json({ data: executionFixture })));
  renderWithQuery(<MemoryRouter><ExecutionDetailPanel assignmentId="work-one" vendor expectedProjectId="project-one" onClose={() => {}} /></MemoryRouter>);
  const user = userEvent.setup();
  const request = await screen.findByRole("button", { name: "Request date change" });
  const details = screen.getByText("Work details & schedule");
  expect(request.compareDocumentPosition(details) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  await user.click(request);
  expect(screen.getByRole("textbox", { name: /Reason/ })).toBeVisible();
  expect(screen.queryByRole("form", { name: "Update work status" })).not.toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Cancel date change" }));
  expect(screen.getByRole("form", { name: "Update work status" })).toBeVisible();
  expect(screen.queryByRole("button", { name: "Cancel date change" })).not.toBeInTheDocument();
});

it("keeps a dirty status draft safe from date-change navigation", async () => {
  server.use(http.get("/api/v1/execution/work/work-one", () => HttpResponse.json({ data: executionFixture })));
  renderWithQuery(<MemoryRouter><ExecutionDetailPanel assignmentId="work-one" vendor onClose={() => {}} /></MemoryRouter>);
  const note = await screen.findByRole("textbox", { name: "Progress note (optional)" });
  await userEvent.setup().type(note, "Work update in progress");
  expect(screen.getByRole("button", { name: "Request date change" })).toBeDisabled();
  expect(note).toHaveValue("Work update in progress");
});

it("renders acknowledgement before secondary details", async () => {
  server.use(http.get("/api/v1/execution/work/work-one", () => HttpResponse.json({ data: { ...executionFixture, schedule: null, acknowledgedAt: null, allowedActions: ["acknowledge"] } })));
  renderWithQuery(<MemoryRouter><ExecutionDetailPanel assignmentId="work-one" vendor onClose={() => {}} /></MemoryRouter>);
  const form = await screen.findByRole("form", { name: "Update Main Line workflow" });
  expect(form.compareDocumentPosition(screen.getByText("Work details & schedule")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
});
