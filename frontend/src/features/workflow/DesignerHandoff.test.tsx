import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../../api/client";
import { renderWithQuery } from "../../test/render";
import { authorizationFor } from "../../test/authFixtures";
import * as workflowApi from "./projectWorkflowApi";
import type { DesignWorkflowView } from "./projectWorkflowApi";
import { DesignerHandoff, indiaDateTimeToUtc } from "./DesignerHandoff";
import { collectionStatus } from "./keyCollectionClock";

const access = vi.hoisted(() => ({ role: "client" as "client" | "designer" | "super_admin" }));
vi.mock("../../auth/AuthProvider", () => ({ useAuth: () => ({ user: { id: "client-one", role: access.role }, authorization: authorizationFor(access.role, ["projects.design_workflow.act"]) }) }));
const initial: DesignWorkflowView = {
  projectId: "project-one", projectName: "Courtyard Home", serverNow: "2026-11-25T09:00:00.000Z", floors: [], estimateApprovalStatus: "approved",
  designerHandoff: { initialEstimateApproved: true, executionAvailable: false, state: "awaiting_client_schedule", designer: { id: "designer-one", name: "Ananya" }, assignmentRevision: "accepted-v2", appointment: null, canSchedule: true, blockers: ["Complete Internal Kickoff.", "Complete Client Kickoff."] },
  projectStages: [{ id: "key-stage", type: "key_collection", name: "Key Collection", order: 3, dependencyStageIds: [], status: "not_started", progress: null, deadlineAt: null, deadlineTaskId: null, tasks: [],
    operational: { status: "not_started", version: 7, availableActions: [], blockingReasons: [], facts: [], history: [], timing: { state: "waiting", startsAt: null, targetAt: null, originalTargetAt: null, endsAt: null, remainingMs: null, band: null, clockOwner: null, designerElapsedMs: 0, clientElapsedMs: 0 } }
  }]
};
function scheduledWorkflow(): DesignWorkflowView {
  return { ...initial, receivedAt: Date.now(), designerHandoff: { ...initial.designerHandoff!, state: "scheduled", canSchedule: false,
    appointment: { mode: "within_48_hours", confirmedAt: initial.serverNow, originalDeadlineAt: "2026-11-27T09:00:00Z", deadlineAt: "2026-11-27T09:00:00Z",
      receivedAt: null, handedOverAt: null, completedAt: null, remainingMs: 48 * 60 * 60_000, overdue: false }
  } };
}
type Handoff = NonNullable<DesignWorkflowView["designerHandoff"]>;
type Appointment = NonNullable<Handoff["appointment"]>;
const greenTiming = { appointmentId: "appointment-one", zone: "green" as const, orangeAt: "2026-11-26T09:00:00.000Z", redAt: "2026-11-26T21:00:00.000Z",
  orangeWarningAt: "2026-11-26T08:30:00.000Z", redWarningAt: "2026-11-26T20:30:00.000Z" };
function withHandoff(base: DesignWorkflowView, handoff: Partial<Handoff>, appointment?: Partial<Appointment>): DesignWorkflowView {
  const current = base.designerHandoff!;
  return { ...base, designerHandoff: { ...current, ...handoff, ...(appointment ? { appointment: { ...current.appointment!, ...appointment } } : {}) } };
}
const clientCard = () => screen.getByRole("region", { name: "Designer handoff" });
function expectPill(label: string, zone: string) {
  const pill = within(clientCard()).getByText("Key collection status:").closest<HTMLElement>("[data-zone]");
  expect(pill).not.toBeNull();
  expect(pill).toHaveAttribute("data-zone", zone);
  expect(pill).not.toHaveAttribute("role");
  expect(within(pill!).getByText(label)).toBeVisible();
  expect(pill).toHaveTextContent(`Key collection status: ${label}`);
}
function expectNoProgressTracker() {
  const card = within(clientCard());
  expect(card.queryByRole("list", { name: "Key collection progress" })).not.toBeInTheDocument();
  for (const label of ["Designer assigned", "Time confirmed", "Handover confirmed"]) {
    expect(card.queryByText(label)).not.toBeInTheDocument();
  }
}
function dueLine() {
  const time = clientCard().querySelector<HTMLElement>('time:not([role="timer"])');
  expect(time).not.toBeNull();
  let line: HTMLElement | null = time;
  while (line && !/Keys due by/.test(line.textContent ?? "")) line = line.parentElement;
  expect(line).not.toBeNull();
  return { time: time!, line: line! };
}

beforeEach(() => { access.role = "client"; });
afterEach(() => { vi.useRealTimers(); });

describe("DesignerHandoff", () => {
  it("confirms 48 hours before kickoffs with exact assignment and workflow versions", async () => {
    const save = vi.spyOn(workflowApi, "performDesignWorkflowAction").mockResolvedValue({ version: 8 });
    const user = userEvent.setup(); const view = renderWithQuery(<DesignerHandoff workflow={initial} presentation="client" />);
    expect(screen.getByRole("heading", { level: 3, name: "Ananya" })).toBeVisible();
    expect(screen.getByText("Action needed")).toBeVisible();
    expect(screen.queryByText("Complete Internal Kickoff.")).not.toBeInTheDocument();
    expect(screen.queryByText("Complete Client Kickoff.")).not.toBeInTheDocument();
    expect(screen.queryByRole("timer")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Confirm 48-hour window" }));
    await waitFor(() => expect(save).toHaveBeenCalledWith({ projectId: "project-one", stageId: "key-stage", action: "key_collection_schedule", expectedVersion: 7, idempotencyKey: expect.any(String), data: { mode: "within_48_hours", expectedAssignmentRevision: "accepted-v2" } }));
    expect(await screen.findByText("Key collection time confirmed.")).toBeVisible();
    expect(screen.getByRole("button", { name: "Confirm 48-hour window" })).toBeDisabled();
    expect(screen.queryByRole("timer")).not.toBeInTheDocument();
    view.rerender(<DesignerHandoff workflow={scheduledWorkflow()} presentation="client" />);
    expect(screen.getByRole("timer", { name: "Time until key collection" })).toHaveTextContent("48:00:00 remaining");
  });

  it("does not start a countdown when the 48-hour confirmation fails", async () => {
    vi.spyOn(workflowApi, "performDesignWorkflowAction").mockRejectedValue(new ApiError(503, "UNAVAILABLE", "Please retry."));
    const user = userEvent.setup(); renderWithQuery(<DesignerHandoff workflow={initial} presentation="client" />);
    await user.click(screen.getByRole("button", { name: "Confirm 48-hour window" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Please retry.");
    expect(screen.queryByRole("timer")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Confirm 48-hour window" })).toBeEnabled();
  });

  it("submits a chosen date explicitly in Asia/Kolkata and rejects past times", async () => {
    const save = vi.spyOn(workflowApi, "performDesignWorkflowAction").mockResolvedValue({ version: 8 });
    const user = userEvent.setup(); renderWithQuery(<DesignerHandoff workflow={initial} presentation="client" />);
    await user.click(screen.getByRole("radio", { name: "Choose date and time" }));
    const input = screen.getByLabelText("Key collection date and time (Asia/Kolkata)");
    fireEvent.change(input, { target: { value: "2026-11-24T14:30" } }); await user.click(screen.getByRole("button", { name: "Confirm date" }));
    expect(screen.getByText("Choose a future date and time in Asia/Kolkata.")).toBeVisible(); expect(save).not.toHaveBeenCalled();
    fireEvent.change(input, { target: { value: "2026-11-28T14:30" } }); await user.click(screen.getByRole("button", { name: "Confirm date" }));
    await waitFor(() => expect(save).toHaveBeenCalledWith(expect.objectContaining({ data: { mode: "chosen_datetime", scheduledAt: "2026-11-28T09:00:00.000Z", expectedAssignmentRevision: "accepted-v2" } })));
  });

  it("preserves entered time and the same idempotency key after a transport error", async () => {
    const save = vi.spyOn(workflowApi, "performDesignWorkflowAction").mockRejectedValue(new ApiError(503, "UNAVAILABLE", "Please retry."));
    const user = userEvent.setup(); renderWithQuery(<DesignerHandoff workflow={initial} presentation="client" />);
    await user.click(screen.getByRole("radio", { name: "Choose date and time" }));
    const input = screen.getByLabelText("Key collection date and time (Asia/Kolkata)"); fireEvent.change(input, { target: { value: "2026-11-28T14:30" } });
    await user.click(screen.getByRole("button", { name: "Confirm date" })); expect(await screen.findByRole("alert")).toHaveTextContent("Please retry.");
    expect(input).toHaveValue("2026-11-28T14:30"); await user.click(screen.getByRole("button", { name: "Confirm date" }));
    await waitFor(() => expect(save).toHaveBeenCalledTimes(2)); expect(save.mock.calls[0]).toEqual(save.mock.calls[1]);
  });

  it("anchors the deadline to server time, retains it on remount and stops on receipt", () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date("2030-01-01T00:00:00Z"));
    const workflow = { ...scheduledWorkflow(), receivedAt: Date.now() - 60 * 60_000 };
    const view = renderWithQuery(<DesignerHandoff workflow={workflow} presentation="designer" />);
    expect(screen.getByRole("timer")).toHaveTextContent("47:00:00 remaining");
    act(() => { vi.advanceTimersByTime(60 * 60_000); }); expect(screen.getByRole("timer")).toHaveTextContent("46:00:00 remaining");
    view.unmount(); const remounted = renderWithQuery(<DesignerHandoff workflow={workflow} presentation="designer" />);
    expect(screen.getByRole("timer")).toHaveTextContent("46:00:00 remaining");
    remounted.rerender(<DesignerHandoff workflow={{ ...workflow, designerHandoff: { ...workflow.designerHandoff!, state: "received", appointment: { ...workflow.designerHandoff!.appointment!, receivedAt: "2026-11-25T11:00:00Z" } } }} presentation="designer" />);
    expect(screen.queryByRole("timer")).not.toBeInTheDocument(); expect(screen.getByText(/Designer has received the keys/)).toBeVisible();
  });

  it.each(["client", "designer"] as const)("ticks every second in the %s view with total hours and quiet timer semantics", presentation => {
    vi.useFakeTimers(); vi.setSystemTime(new Date(initial.serverNow));
    renderWithQuery(<DesignerHandoff workflow={scheduledWorkflow()} presentation={presentation} />);
    const timer = screen.getByRole("timer", { name: "Time until key collection" });
    expect(timer).toHaveAttribute("aria-live", "off");
    expect(timer).toHaveTextContent("48:00:00 remaining");
    act(() => { vi.advanceTimersByTime(1000); }); expect(timer).toHaveTextContent("47:59:59 remaining");
    act(() => { vi.advanceTimersByTime(1000); }); expect(timer).toHaveTextContent("47:59:58 remaining");
    act(() => { vi.advanceTimersByTime(59_000); }); expect(timer).toHaveTextContent("47:58:59 remaining");
  });

  it("reanchors refreshed workflow time without resetting the saved deadline and cleans up its interval", () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date("2030-01-01T00:00:00Z"));
    const setInterval = vi.spyOn(window, "setInterval");
    const clearInterval = vi.spyOn(window, "clearInterval");
    const workflow = scheduledWorkflow();
    const view = renderWithQuery(<DesignerHandoff workflow={workflow} presentation="client" />);
    const originalInterval = setInterval.mock.results.at(-1)!.value;
    act(() => { vi.advanceTimersByTime(2000); });
    expect(screen.getByRole("timer")).toHaveTextContent("47:59:58 remaining");
    view.rerender(<DesignerHandoff workflow={{ ...workflow, serverNow: "2026-11-25T10:15:30Z", receivedAt: Date.now() }} presentation="client" />);
    expect(screen.getByRole("timer")).toHaveTextContent("46:44:30 remaining");
    expect(screen.getByRole("timer")).toHaveAttribute("datetime", workflow.designerHandoff!.appointment!.deadlineAt);
    expect(clearInterval).toHaveBeenCalledWith(originalInterval);
    act(() => { vi.advanceTimersByTime(1000); });
    expect(screen.getByRole("timer")).toHaveTextContent("46:44:29 remaining");
    const refreshedInterval = setInterval.mock.results.at(-1)!.value;
    view.unmount(); expect(clearInterval).toHaveBeenCalledWith(refreshedInterval);
    setInterval.mockRestore(); clearInterval.mockRestore();
  });

  it("accounts for elapsed time when a background tab misses ticks", () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date(initial.serverNow));
    const workflow = scheduledWorkflow();
    renderWithQuery(<DesignerHandoff workflow={workflow} presentation="designer" />);
    act(() => { vi.setSystemTime(new Date(Date.now() + 5 * 60 * 60_000)); vi.advanceTimersByTime(1000); });
    expect(screen.getByRole("timer")).toHaveTextContent("42:59:59 remaining");
    expect(screen.getByRole("timer")).toHaveAttribute("datetime", workflow.designerHandoff!.appointment!.deadlineAt);
  });

  it("changes from the last second through due now into an increasing overdue clock", () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date(initial.serverNow));
    const workflow = { ...scheduledWorkflow(), serverNow: "2026-11-27T08:59:59Z" };
    renderWithQuery(<DesignerHandoff workflow={workflow} presentation="client" />);
    expect(screen.getByRole("timer", { name: "Time until key collection" })).toHaveTextContent("00:00:01 remaining");
    act(() => { vi.advanceTimersByTime(1000); });
    expect(screen.getByRole("timer", { name: "Key collection due now" })).toHaveTextContent("00:00:00 · Due now");
    act(() => { vi.advanceTimersByTime(1000); });
    expect(screen.getByRole("timer", { name: "Key collection overdue" })).toHaveTextContent("Overdue by 00:00:01");
    act(() => { vi.advanceTimersByTime(1000); });
    expect(screen.getByRole("timer")).toHaveTextContent("Overdue by 00:00:02");
  });

  it("uses the saved chosen date beyond 48 hours and suppresses the timer after completion", () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date(initial.serverNow));
    const workflow = scheduledWorkflow();
    workflow.designerHandoff!.appointment = { ...workflow.designerHandoff!.appointment!, mode: "chosen_datetime", deadlineAt: "2026-11-28T11:04:05Z", originalDeadlineAt: "2026-11-28T11:04:05Z" };
    const view = renderWithQuery(<DesignerHandoff workflow={workflow} presentation="client" />);
    expect(screen.getByRole("timer")).toHaveTextContent("74:04:05 remaining");
    expect(screen.getByRole("timer")).toHaveAttribute("datetime", "2026-11-28T11:04:05Z");
    view.rerender(<DesignerHandoff workflow={{ ...workflow, designerHandoff: { ...workflow.designerHandoff!, state: "completed", appointment: { ...workflow.designerHandoff!.appointment!, completedAt: initial.serverNow } } }} presentation="client" />);
    expect(screen.queryByRole("timer")).not.toBeInTheDocument();
    expect(within(screen.getByRole("region", { name: "Designer handoff" })).getByRole("status")).toHaveTextContent("Key collection completed.");
  });

  it.each(["deadline", "server clock", "appointment"])("shows unavailable timing rather than a fabricated countdown for invalid %s", invalid => {
    const workflow = scheduledWorkflow();
    if (invalid === "deadline") workflow.designerHandoff!.appointment!.deadlineAt = "invalid";
    if (invalid === "server clock") workflow.serverNow = "invalid";
    if (invalid === "appointment") workflow.designerHandoff!.appointment = null;
    renderWithQuery(<DesignerHandoff workflow={workflow} presentation="designer" />);
    expect(screen.queryByRole("timer")).not.toBeInTheDocument();
    expect(within(screen.getByRole("region", { name: "Designer handoff" })).getByRole("status")).toHaveTextContent("The collection deadline is unavailable.");
    expect(screen.queryByText(/NaN|Infinity/)).not.toBeInTheDocument();
  });

  it("shows pending and missing assignment states distinctly and prevents on-behalf scheduling", () => {
    access.role = "super_admin";
    const view = renderWithQuery(<DesignerHandoff workflow={initial} presentation="client" />);
    expect(screen.queryByRole("form")).not.toBeInTheDocument();
    view.rerender(<DesignerHandoff workflow={{ ...initial, designerHandoff: { ...initial.designerHandoff!, state: "awaiting_designer", designer: null, canSchedule: false } }} presentation="client" />);
    expect(screen.getByText("Your estimate is approved. We’ll assign your designer soon.")).toBeVisible();
    view.rerender(<DesignerHandoff workflow={{ ...initial, designerHandoff: undefined }} presentation="client" />);
    expect(screen.queryByText(/assign your designer soon/)).not.toBeInTheDocument(); expect(screen.getByText(/assignment details are unavailable/)).toBeVisible();
  });

  it("converts India calendar time without using the browser timezone or normalizing invalid dates", () => {
    expect(indiaDateTimeToUtc("2026-12-01T09:30")).toBe("2026-12-01T04:00:00.000Z");
    expect(indiaDateTimeToUtc("2026-02-30T09:30")).toBeNull(); expect(indiaDateTimeToUtc("not-a-date")).toBeNull();
  });
});

describe("DesignerHandoff client card", () => {
  it("names the designer in the only card heading and hides the initials monogram from assistive technology", () => {
    renderWithQuery(<DesignerHandoff workflow={withHandoff(initial, { designer: { id: "designer-one", name: "Ananya Rao" } })} presentation="client" />);
    const card = clientCard();
    expect(within(card).getByRole("heading", { level: 3, name: "Ananya Rao" })).toBeVisible();
    expect(within(card).getAllByRole("heading", { level: 3 })).toHaveLength(1);
    expect(within(card).getByText("Your interior designer")).toBeVisible();
    expect(within(card).getByText("AR").closest('[aria-hidden="true"]')).not.toBeNull();
    expect(screen.queryByText(/Your designer, .* is assigned/)).not.toBeInTheDocument();
  });

  it("shows a placeholder identity and the assignment message while the designer is being assigned", () => {
    renderWithQuery(<DesignerHandoff workflow={withHandoff(initial, { state: "awaiting_designer", designer: null, canSchedule: false, blockers: [] })} presentation="client" />);
    const card = clientCard();
    expect(within(card).getByRole("heading", { level: 3, name: /assigning your designer/ })).toBeVisible();
    expect(within(card).queryByText("Your interior designer")).not.toBeInTheDocument();
    expectPill("Assigning designer", "neutral");
    expect(within(card).getByRole("heading", { level: 4, name: "Key collection" })).toBeVisible();
    expect(within(card).getByText("Your estimate is approved. We’ll assign your designer soon.")).toBeVisible();
    expectNoProgressTracker();
    expect(within(card).queryByRole("heading", { name: "Before key collection" })).not.toBeInTheDocument();
    expect(screen.queryByRole("form")).not.toBeInTheDocument();
    expect(screen.queryByRole("timer")).not.toBeInTheDocument();
  });

  it("asks the Client to act and keeps the existing schedule form inside the card", () => {
    renderWithQuery(<DesignerHandoff workflow={initial} presentation="client" />);
    const card = clientCard();
    expect(within(card).getByRole("heading", { level: 3, name: "Ananya" })).toBeVisible();
    expect(within(card).getByText("Your interior designer")).toBeVisible();
    expectPill("Action needed", "action");
    expect(within(card).getByRole("heading", { level: 4, name: "Key collection" })).toBeVisible();
    expect(within(card).getByText("Please confirm key collection within 48 hours or choose a date and time that works for you.")).toBeVisible();
    expect(within(card).getByText("The countdown starts when you confirm a time.")).toBeVisible();
    expectNoProgressTracker();
    const form = within(card).getByRole("form", { name: "Schedule key collection" });
    expect(within(form).getByRole("button", { name: "Confirm 48-hour window" })).toBeEnabled();
    expect(within(card).queryByRole("heading", { name: "Before key collection" })).not.toBeInTheDocument();
    expect(initial.designerHandoff!.blockers.length).toBeGreaterThan(0);
    for (const blocker of initial.designerHandoff!.blockers) expect(within(card).queryByText(blocker)).not.toBeInTheDocument();
    expect(screen.queryByText("The deadline keeps running while these are open.")).not.toBeInTheDocument();
    expect(screen.queryByRole("timer")).not.toBeInTheDocument();
  });

  it("shows the scheduled due date and current step while hiding staff blockers and the deadline note", () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date(initial.serverNow));
    const workflow = withHandoff({ ...scheduledWorkflow(), receivedAt: Date.now() }, {}, { timing: greenTiming });
    const appointment = workflow.designerHandoff!.appointment!;
    renderWithQuery(<DesignerHandoff workflow={workflow} presentation="client" showTimer={false} />);
    const card = clientCard();
    expect(within(card).getByRole("heading", { level: 3, name: "Ananya" })).toBeVisible();
    const expected = collectionStatus(appointment, Date.parse(initial.serverNow));
    expect(expected).toEqual({ zone: "green", label: "On track" });
    expectPill(expected!.label, expected!.zone);
    expect(within(card).getByRole("heading", { level: 4, name: "Key collection" })).toBeVisible();
    const { time, line } = dueLine();
    expect(time).toHaveAttribute("datetime", appointment.deadlineAt);
    expect(line).toHaveTextContent(/Keys due by .+IST/);
    expect(within(card).getByText("Awaiting key collection")).toBeVisible();
    expectNoProgressTracker();
    expect(within(card).queryByRole("heading", { name: "Before key collection" })).not.toBeInTheDocument();
    expect(workflow.designerHandoff!.blockers.length).toBeGreaterThan(0);
    for (const blocker of workflow.designerHandoff!.blockers) expect(within(card).queryByText(blocker)).not.toBeInTheDocument();
    expect(within(card).queryByText("The deadline keeps running while these are open.")).not.toBeInTheDocument();
    expect(screen.queryByText(/deadline continues/)).not.toBeInTheDocument();
    expect(screen.queryByRole("timer")).not.toBeInTheDocument();
    expect(screen.queryByText(/NaN|Infinity/)).not.toBeInTheDocument();
  });

  it.each([
    { at: "2026-11-25T09:00:00.000Z", label: "On track", zone: "green" },
    { at: "2026-11-26T10:00:00.000Z", label: "Attention", zone: "orange" },
    { at: "2026-11-26T22:00:00.000Z", label: "Urgent", zone: "red" },
    { at: "2026-11-27T10:00:00.000Z", label: "Overdue", zone: "red" }
  ])("uses the shared header status helper for the pill at $at ($label)", ({ at, label, zone }) => {
    vi.useFakeTimers(); vi.setSystemTime(new Date(at));
    const workflow = withHandoff({ ...scheduledWorkflow(), serverNow: at, receivedAt: Date.now() }, {}, { timing: greenTiming });
    renderWithQuery(<DesignerHandoff workflow={workflow} presentation="client" showTimer={false} />);
    expect(collectionStatus(workflow.designerHandoff!.appointment!, Date.parse(at))).toEqual({ zone, label });
    expectPill(label, zone);
  });

  it("moves the pill across a zone boundary as the server-anchored clock ticks", () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date("2026-11-26T08:59:59.000Z"));
    const workflow = withHandoff({ ...scheduledWorkflow(), serverNow: "2026-11-26T08:59:59.000Z", receivedAt: Date.now() }, {}, { timing: greenTiming });
    renderWithQuery(<DesignerHandoff workflow={workflow} presentation="client" showTimer={false} />);
    expectPill("On track", "green");
    act(() => { vi.advanceTimersByTime(1000); });
    expectPill("Attention", "orange");
  });

  it("omits the blocker checklist and running-deadline note when nothing is open", () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date(initial.serverNow));
    renderWithQuery(<DesignerHandoff workflow={withHandoff(scheduledWorkflow(), { blockers: [] }, { timing: greenTiming })} presentation="client" showTimer={false} />);
    expect(dueLine().line).toHaveTextContent(/Keys due by .+IST/);
    expect(screen.queryByRole("heading", { name: "Before key collection" })).not.toBeInTheDocument();
    expect(screen.queryByText("The deadline keeps running while these are open.")).not.toBeInTheDocument();
    expect(screen.queryByText(/deadline continues/)).not.toBeInTheDocument();
  });

  it("renders the countdown only when requested and a neutral pill when timing boundaries are missing", () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date(initial.serverNow));
    const workflow = scheduledWorkflow();
    const view = renderWithQuery(<DesignerHandoff workflow={workflow} presentation="client" />);
    expectPill("Timing unavailable", "neutral");
    expect(within(clientCard()).getByRole("timer", { name: "Time until key collection" })).toHaveTextContent("48:00:00 remaining");
    expect(dueLine().time).toHaveAttribute("datetime", workflow.designerHandoff!.appointment!.deadlineAt);
    view.rerender(<DesignerHandoff workflow={workflow} presentation="client" showTimer={false} />);
    expect(screen.queryByRole("timer")).not.toBeInTheDocument();
    expect(dueLine().line).toHaveTextContent(/Keys due by .+IST/);
    expectPill("Timing unavailable", "neutral");
  });

  it.each(["deadline", "appointment"])("keeps the unavailable-deadline status in the card for an invalid %s", invalid => {
    const workflow = scheduledWorkflow();
    if (invalid === "deadline") workflow.designerHandoff!.appointment!.deadlineAt = "invalid";
    else workflow.designerHandoff!.appointment = null;
    renderWithQuery(<DesignerHandoff workflow={workflow} presentation="client" />);
    const card = clientCard();
    expect(within(card).getByRole("heading", { level: 3, name: "Ananya" })).toBeVisible();
    expect(within(card).getByRole("status")).toHaveTextContent("The collection deadline is unavailable. Refresh the project before continuing.");
    expect(within(card).getByText("Key collection status:").closest("[data-zone]")).toHaveAttribute("data-zone", "neutral");
    expect(within(card).queryByRole("list", { name: "Key collection progress" })).not.toBeInTheDocument();
    expect(screen.queryByRole("timer")).not.toBeInTheDocument();
    expect(screen.queryByText(/Keys due by/)).not.toBeInTheDocument();
    expect(screen.queryByText(/NaN|Infinity/)).not.toBeInTheDocument();
  });

  it("never renders a fabricated countdown in the card when the server clock is invalid", () => {
    renderWithQuery(<DesignerHandoff workflow={{ ...scheduledWorkflow(), serverNow: "invalid" }} presentation="client" />);
    expect(clientCard()).toBeVisible();
    expect(screen.queryByRole("timer")).not.toBeInTheDocument();
    expect(screen.queryByText(/NaN|Infinity/)).not.toBeInTheDocument();
  });

  it.each([
    { handover: "pending", handedOverAt: null, message: "The Designer has received the keys. Your handover confirmation is still required." },
    { handover: "confirmed", handedOverAt: "2026-11-25T12:00:00Z", message: "The Designer has received the keys." }
  ])("reports key receipt with handover $handover", ({ handedOverAt, message }) => {
    const workflow = withHandoff(scheduledWorkflow(), { state: "received", blockers: [] }, { receivedAt: "2026-11-25T11:00:00Z", handedOverAt, timing: null });
    renderWithQuery(<DesignerHandoff workflow={workflow} presentation="client" />);
    const card = clientCard();
    expect(within(card).getByRole("heading", { level: 3, name: "Ananya" })).toBeVisible();
    expectPill("Keys collected", "done");
    expect(within(card).getByRole("status").textContent?.replace(/\s+/g, " ").trim()).toBe(message);
    expectNoProgressTracker();
    expect(screen.queryByRole("timer")).not.toBeInTheDocument();
  });

  it("shows a compact completed card with the completion message", () => {
    const workflow = withHandoff(scheduledWorkflow(), { state: "completed", blockers: [] },
      { receivedAt: "2026-11-25T11:00:00Z", handedOverAt: "2026-11-25T12:00:00Z", completedAt: "2026-11-25T12:00:00Z", timing: null });
    renderWithQuery(<DesignerHandoff workflow={workflow} presentation="client" />);
    const card = clientCard();
    expect(within(card).getByRole("status")).toHaveTextContent("Key collection completed.");
    expectPill("Completed", "done");
    expectNoProgressTracker();
    expect(screen.queryByRole("timer")).not.toBeInTheDocument();
    expect(screen.queryByRole("form")).not.toBeInTheDocument();
  });

  it("keeps the source-issue status without a tracker or schedule form", () => {
    renderWithQuery(<DesignerHandoff workflow={withHandoff(initial, { state: "source_issue", canSchedule: false })} presentation="client" />);
    const card = clientCard();
    expect(within(card).getByRole("status")).toHaveTextContent("Designer assignment details need attention. Refresh the project before scheduling key collection.");
    expectPill("Needs attention", "neutral");
    expect(within(card).queryByRole("list", { name: "Key collection progress" })).not.toBeInTheDocument();
    expect(screen.queryByRole("form")).not.toBeInTheDocument();
    expect(screen.queryByRole("timer")).not.toBeInTheDocument();
  });

  it("keeps the unavailable-assignment status without a handoff and renders nothing before estimate approval", () => {
    const view = renderWithQuery(<DesignerHandoff workflow={{ ...initial, designerHandoff: undefined }} presentation="client" />);
    expect(within(clientCard()).getByRole("status")).toHaveTextContent("Designer assignment details are unavailable. Refresh the project to try again.");
    view.rerender(<DesignerHandoff workflow={withHandoff(initial, { state: "awaiting_approval", designer: null, canSchedule: false })} presentation="client" />);
    expect(screen.queryByRole("region", { name: "Designer handoff" })).not.toBeInTheDocument();
    expect(screen.queryByRole("heading")).not.toBeInTheDocument();
  });

  it("shows assignment to the signed-in Designer and the recorded completion status", () => {
    access.role = "designer";
    renderWithQuery(<DesignerHandoff workflow={withHandoff(initial, {
      state: "completed",
      designer: { id: "client-one", name: "Assigned Designer Name" }
    })} presentation="designer" />);
    expect(screen.getByText("Assigned to you")).toBeVisible();
    expect(screen.getByText("Assigned Designer Name")).toBeVisible();
    expect(screen.getByText("Key collection completed.")).toHaveAttribute("role", "status");
  });

  it("leaves the designer presentation without the client card", () => {
    const view = renderWithQuery(<DesignerHandoff workflow={initial} presentation="designer" />);
    expect(screen.getByRole("heading", { name: "Key collection appointment" })).toBeVisible();
    expect(screen.getByText("Assigned Designer")).toBeVisible();
    expect(screen.getByText("Ananya")).toBeVisible();
    expect(screen.getByText("Before key collection:")).toBeVisible();
    expect(screen.queryByText("Your interior designer")).not.toBeInTheDocument();
    expect(screen.queryByRole("list", { name: "Key collection progress" })).not.toBeInTheDocument();
    expect(screen.queryByText("Key collection status:")).not.toBeInTheDocument();
    expect(screen.queryByRole("form")).not.toBeInTheDocument();
    view.rerender(<DesignerHandoff workflow={scheduledWorkflow()} presentation="designer" />);
    expect(screen.getByRole("heading", { name: "Key collection appointment" })).toBeVisible();
    expect(screen.getByText(/Key collection by/)).toHaveTextContent("(Asia/Kolkata)");
    expect(screen.getByText("This appointment deadline continues while kickoff tasks are pending.")).toBeVisible();
    expect(screen.queryByText(/Keys due by/)).not.toBeInTheDocument();
    expect(screen.queryByRole("list", { name: "Key collection progress" })).not.toBeInTheDocument();
  });
});
