import { useState } from "react";
import userEvent from "@testing-library/user-event";
import { act, fireEvent, screen } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { beforeEach, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import { renderWithQuery } from "../../test/render";
import { server } from "../../test/server";
import { executionFixture } from "./executionTestFixtures";
import type { ExecutionWork } from "./executionApi";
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
  const note = await screen.findByRole("textbox", { name: /Work performed/ });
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
  const note = await screen.findByRole("textbox", { name: /Work performed/ });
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

it("requires unchecked acknowledgement declarations and submits dates with the authoritative timing token", async () => {
  const writes: unknown[] = [];
  let work: ExecutionWork = { ...executionFixture, status: "assigned", schedule: null, acknowledgedAt: null, acknowledgementChecklist: null, allowedActions: ["acknowledge"] };
  server.use(http.get("/api/v1/execution/work/work-one", () => HttpResponse.json({ data: work })),
    http.post("/api/v1/vendor/work/work-one/execution", async ({ request }) => {
      writes.push(await request.json());
      work = { ...work, version: 5, acknowledgedAt: "2026-10-08T09:00:00Z", status: "awaiting_schedule", allowedActions: [], proposedSchedule: { status: "pending", revision: 1, startDate: "2026-10-09", finishDate: "2026-10-12", reason: null } };
      return HttpResponse.json({ data: work });
    }));
  renderWithQuery(<MemoryRouter><ExecutionDetailPanel assignmentId="work-one" vendor expectedProjectId="project-one" onClose={() => {}} /></MemoryRouter>);
  const user = userEvent.setup();
  const button = await screen.findByRole("button", { name: "Acknowledge and submit dates" });
  expect(screen.queryByRole("combobox", { name: "Action" })).not.toBeInTheDocument();
  expect(screen.queryByRole("textbox", { name: /Reason/ })).not.toBeInTheDocument();
  const declarations = screen.getAllByRole("checkbox");
  expect(declarations).toHaveLength(3);
  declarations.forEach(field => { expect(field).not.toBeChecked(); expect(field).toBeRequired(); });
  await user.type(screen.getByLabelText(/^Start date/), "2026-10-09");
  await user.type(screen.getByLabelText(/^Tentative completion date/), "2026-10-12");
  await user.click(button);
  expect(writes).toHaveLength(0);
  for (const field of declarations) await user.click(field);
  await user.click(button);
  expect(await screen.findByText("Awaiting Project Manager approval")).toBeVisible();
  expect(writes).toEqual([expect.objectContaining({ action: "acknowledge", expectedVersion: 4, startDate: "2026-10-09", finishDate: "2026-10-12", constraintsVersion: "timing-one", checklist: { version: 1, scopeReviewed: true, requirementsReviewed: true, resourcesPlanned: true } })]);
});

it("shows an unavailable timeline and prevents a date submission without inventing bounds", async () => {
  server.use(http.get("/api/v1/execution/work/work-one", () => HttpResponse.json({ data: { ...executionFixture, schedule: null, acknowledgedAt: null, acknowledgementChecklist: null, scheduleConstraints: null, allowedActions: ["acknowledge"] } })));
  renderWithQuery(<MemoryRouter><ExecutionDetailPanel assignmentId="work-one" vendor onClose={() => {}} /></MemoryRouter>);
  expect(await screen.findByText("Scheduling is pending Project Manager review.")).toBeVisible();
  expect(screen.getByRole("button", { name: "Acknowledge and submit dates" })).toBeDisabled();
  expect(screen.getByLabelText(/^Start date/)).not.toHaveAttribute("min");
});

it("preserves checklist and dates after a timing conflict and requires explicit review of the changed bounds", async () => {
  let work: ExecutionWork = { ...executionFixture, status: "assigned", schedule: null, acknowledgedAt: null, acknowledgementChecklist: null, allowedActions: ["acknowledge"] };
  const writes: Array<Record<string, unknown>> = [];
  server.use(http.get("/api/v1/execution/work/work-one", () => HttpResponse.json({ data: work })),
    http.post("/api/v1/vendor/work/work-one/execution", async ({ request }) => {
      writes.push(await request.json() as Record<string, unknown>);
      if (writes.length === 1) {
        work = { ...work, scheduleConstraints: { ...work.scheduleConstraints!, version: "timing-two", latestFinishDate: "2026-10-15" } };
        return HttpResponse.json({ error: { code: "CONFLICT", message: "Project timing changed." } }, { status: 409 });
      }
      work = { ...work, version: 5, allowedActions: [] };
      return HttpResponse.json({ data: work });
    }));
  renderWithQuery(<MemoryRouter><ExecutionDetailPanel assignmentId="work-one" vendor expectedProjectId="project-one" onClose={() => {}} /></MemoryRouter>);
  const user = userEvent.setup();
  const button = await screen.findByRole("button", { name: "Acknowledge and submit dates" });
  for (const checkbox of screen.getAllByRole("checkbox")) await user.click(checkbox);
  await user.type(screen.getByLabelText(/^Start date/), "2026-10-09");
  await user.type(screen.getByLabelText(/^Tentative completion date/), "2026-10-12");
  await user.click(button);
  const review = await screen.findByRole("button", { name: "Use reviewed version 4" });
  expect(screen.getByLabelText(/^Tentative completion date/)).toHaveValue("2026-10-12");
  screen.getAllByRole("checkbox").forEach(checkbox => expect(checkbox).toBeChecked());
  expect(button).toBeDisabled();
  await user.click(review);
  await user.click(button);
  expect(await screen.findByText("Update saved.")).toBeVisible();
  expect(writes.map(write => write.constraintsVersion)).toEqual(["timing-one", "timing-two"]);
});


const internalPriority: NonNullable<ExecutionWork["priorityDeadline"]> = {
  priority: "p2", startedAt: "2026-10-08T09:00:00Z", originalDueAt: "2026-10-22T09:00:00Z",
  timezone: "Asia/Kolkata", completedAt: null, status: "on_track"
};
it.each(["acknowledge", "propose_schedule"] as const)("hides internal timing throughout vendor %s while retaining usable bounds", async action => {
  const work: ExecutionWork = { ...executionFixture, priorityDeadline: internalPriority, schedule: null,
    status: "awaiting_schedule", allowedActions: [action] };
  server.use(http.get("/api/v1/execution/work/work-one", () => HttpResponse.json({ data: work })));
  renderWithQuery(<MemoryRouter><ExecutionDetailPanel assignmentId="work-one" vendor onClose={() => {}} /></MemoryRouter>);
  const form = await screen.findByRole("form", { name: "Update Main Line workflow" });
  expect(screen.queryByText(/Priority/i)).not.toBeInTheDocument();
  expect(screen.queryByText("Project execution deadline")).not.toBeInTheDocument();
  expect(screen.queryByText(/project execution days/)).not.toBeInTheDocument();
  expect(screen.getByText("Project commitment")).toBeVisible();
  expect(screen.getByText("Latest permitted completion")).toBeVisible();
  expect(screen.getByText("20 Nov 2026")).toBeVisible();
  expect(screen.queryByText("30 Nov 2026")).not.toBeInTheDocument();
  expect(screen.getByLabelText(/^Start date/)).toHaveAttribute("min", "2026-10-08");
  expect(screen.getByLabelText(/^Tentative completion date/)).toHaveAttribute("max", "2026-10-22");
  expect(form.querySelectorAll(".execution-schedule__timing dl > div")).toHaveLength(2);
  await userEvent.setup().click(screen.getByText("Work details & schedule"));
  expect(await screen.findByText("Issued quantity")).toBeVisible();
  expect(screen.queryByText(/Priority/i)).not.toBeInTheDocument();
  expect(screen.queryByText("Project execution deadline")).not.toBeInTheDocument();
});

it.each([true, false])("uses a concise vendor review message with a schedule form present: %s", async showForm => {
  const work: ExecutionWork = { ...executionFixture, schedule: null, priorityDeadline: internalPriority,
    scheduleConstraints: { ...executionFixture.scheduleConstraints!, status: "unavailable", calculatedProjectDueDate: null,
      blockers: ["Project execution timing needs setup. Ask the Project Manager to recover the approved timeline.", "The Main Line priority deadline is unavailable. Ask the Project Manager to review it."] },
    allowedActions: showForm ? ["propose_schedule"] : [] };
  const writes = vi.fn();
  server.use(http.get("/api/v1/execution/work/work-one", () => HttpResponse.json({ data: work })),
    http.post("/api/v1/vendor/work/work-one/execution", () => { writes(); return HttpResponse.json({ data: work }); }));
  renderWithQuery(<MemoryRouter><ExecutionDetailPanel assignmentId="work-one" vendor onClose={() => {}} /></MemoryRouter>);
  expect(await screen.findByText("Scheduling is pending Project Manager review.")).toBeVisible();
  expect(screen.queryByText(/Priority/i)).not.toBeInTheDocument();
  expect(screen.queryByText(/recover the approved timeline/)).not.toBeInTheDocument();
  expect(screen.getByText("Project commitment")).toBeVisible();
  if (showForm) {
    expect(screen.getByRole("button", { name: "Propose schedule" })).toBeDisabled();
    fireEvent.submit(screen.getByRole("form", { name: "Update Main Line workflow" }));
    expect(screen.getAllByText("Scheduling is pending Project Manager review.")).toHaveLength(2);
  }
  expect(writes).not.toHaveBeenCalled();
});


it.each([
  ["Project execution timing needs setup. Ask the Project Manager to recover the approved timeline.", "Scheduling is pending Project Manager review."],
  ["Completion must be on or before 2026-10-22.", "Completion must be on or before 2026-10-22."],
  ["The assignment changed. Refresh before retrying.", "The assignment changed. Refresh before retrying."]
])("presents the vendor schedule response safely: %s", async (message, expected) => {
  const work: ExecutionWork = { ...executionFixture, schedule: null, allowedActions: ["propose_schedule"] };
  server.use(http.get("/api/v1/execution/work/work-one", () => HttpResponse.json({ data: work })),
    http.post("/api/v1/vendor/work/work-one/execution", () => HttpResponse.json({ error: { code: "CONFLICT", message } }, { status: 409 })));
  renderWithQuery(<MemoryRouter><ExecutionDetailPanel assignmentId="work-one" vendor onClose={() => {}} /></MemoryRouter>);
  const start = await screen.findByLabelText(/^Start date/);
  fireEvent.change(start, { target: { value: "2026-10-09" } });
  fireEvent.change(screen.getByLabelText(/^Tentative completion date/), { target: { value: "2026-10-12" } });
  await userEvent.setup().click(screen.getByRole("button", { name: "Propose schedule" }));
  expect(await screen.findByText(expected)).toBeVisible();
  if (message !== expected) expect(screen.queryByText(message)).not.toBeInTheDocument();
});


it.each([
  "The approved issued scope is unavailable. Ask Procurement to review the source.",
  "The permitted execution window has expired. The original deadline requires an authorized review."
])("preserves actionable vendor blockers alongside internal timing setup: %s", async actionable => {
  const work: ExecutionWork = { ...executionFixture, schedule: null, allowedActions: ["propose_schedule"],
    scheduleConstraints: { ...executionFixture.scheduleConstraints!, status: "unavailable", blockers: [
      actionable, "Project execution timing needs setup. Ask the Project Manager to recover the approved timeline.",
      "The Main Line priority deadline is unavailable. Ask the Project Manager to review it."
    ] } };
  server.use(http.get("/api/v1/execution/work/work-one", () => HttpResponse.json({ data: work })));
  renderWithQuery(<MemoryRouter><ExecutionDetailPanel assignmentId="work-one" vendor onClose={() => {}} /></MemoryRouter>);
  const message = `${actionable} Scheduling is pending Project Manager review.`;
  expect(await screen.findByText(message)).toBeVisible();
  expect(screen.queryByText(/recover the approved timeline/)).not.toBeInTheDocument();
  expect(screen.queryByText(/Main Line priority deadline/)).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Propose schedule" })).toBeDisabled();
  fireEvent.submit(screen.getByRole("form", { name: "Update Main Line workflow" }));
  expect(screen.getAllByText(message)).toHaveLength(2);
});

it.each(["", "2026-01-01"])("acknowledges reference-mode work with optional dates (%s) despite expired timing", async startDate => {
  const writes: Record<string, unknown>[] = [];
  let work: ExecutionWork = { ...executionFixture, dateMode: "reference", referenceDates: null, status: "assigned", schedule: null, acknowledgedAt: null, acknowledgementChecklist: null, scheduleConstraints: { ...executionFixture.scheduleConstraints!, blockers: ["The execution window has expired."] }, allowedActions: ["acknowledge"] };
  server.use(http.get("/api/v1/execution/work/work-one", () => HttpResponse.json({ data: work })), http.post("/api/v1/vendor/work/work-one/execution", async ({ request }) => {
    writes.push(await request.json() as Record<string, unknown>);
    work = { ...work, version: 5, status: "not_started", allowedActions: ["report", "propose_schedule"], acknowledgedAt: "2026-12-14T08:00:00Z" };
    return HttpResponse.json({ data: work });
  }));
  renderWithQuery(<MemoryRouter><ExecutionDetailPanel assignmentId="work-one" vendor onClose={() => {}} /></MemoryRouter>);
  const button = await screen.findByRole("button", { name: "Acknowledge work" });
  const start = screen.getByLabelText("Start date (optional)");
  const finish = screen.getByLabelText("Tentative completion date (optional)");
  for (const input of [start, finish]) { expect(input).not.toBeRequired(); expect(input).not.toHaveAttribute("min"); expect(input).not.toHaveAttribute("max"); }
  expect(screen.queryByText(/execution window has expired/)).not.toBeInTheDocument();
  const user = userEvent.setup();
  for (const checkbox of screen.getAllByRole("checkbox")) await user.click(checkbox);
  expect(screen.getByLabelText("I can arrange the resources needed for the awarded work.")).toBeChecked();
  if (startDate) fireEvent.change(start, { target: { value: startDate } });
  await user.click(button);
  expect(await screen.findByRole("form", { name: "Update work status" })).toBeVisible();
  expect(writes).toHaveLength(1);
  expect(writes[0]).toMatchObject({ action: "acknowledge", startDate: startDate || null, finishDate: null, checklist: { version: 1, scopeReviewed: true, requirementsReviewed: true, resourcesPlanned: true } });
  expect(writes[0]).not.toHaveProperty("constraintsVersion");
});

it("edits and clears saved reference dates without proposing a schedule", async () => {
  const writes: unknown[] = [];
  const work = { ...executionFixture, dateMode: "reference", schedule: null, referenceDates: { startDate: "2026-12-20", finishDate: "2026-12-22", updatedAt: "2026-12-14T08:00:00Z", updatedById: "vendor-user" }, allowedActions: ["report", "propose_schedule"] };
  server.use(http.get("/api/v1/execution/work/work-one", () => HttpResponse.json({ data: work })), http.post("/api/v1/vendor/work/work-one/execution", async ({ request }) => { writes.push(await request.json()); return HttpResponse.json({ data: { ...work, version: 5 } }); }));
  renderWithQuery(<MemoryRouter><ExecutionDetailPanel assignmentId="work-one" vendor onClose={() => {}} /></MemoryRouter>);
  const user = userEvent.setup();
  await user.click(await screen.findByRole("button", { name: "Edit reference dates" }));
  expect(screen.getByLabelText("Start date (optional)")).toHaveValue("2026-12-20");
  fireEvent.change(screen.getByLabelText("Start date (optional)"), { target: { value: "" } });
  fireEvent.change(screen.getByLabelText("Tentative completion date (optional)"), { target: { value: "" } });
  expect(screen.queryByRole("textbox", { name: /Reason/ })).not.toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Save reference dates" }));
  expect(await screen.findByRole("form", { name: "Update work status" })).toBeVisible();
  expect(writes).toEqual([expect.objectContaining({ action: "propose_schedule", startDate: null, finishDate: null })]);
});

it("keeps acknowledgement unavailable when the authoritative date mode is missing", async () => {
  server.use(http.get("/api/v1/execution/work/work-one", () => HttpResponse.json({ data: { ...executionFixture, dateMode: undefined, schedule: null, acknowledgedAt: null, allowedActions: ["acknowledge"] } })));
  renderWithQuery(<MemoryRouter><ExecutionDetailPanel assignmentId="work-one" vendor onClose={() => {}} /></MemoryRouter>);
  expect(await screen.findByRole("button", { name: "Acknowledge and submit dates" })).toBeDisabled();
});
