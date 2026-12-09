import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { describe, expect, it, vi } from "vitest";
import type { ExecutionWork } from "../execution/executionApi";
import { executionFixture } from "../execution/executionTestFixtures";
import { VendorAssignmentList } from "./VendorAssignmentList";

function show(items: ExecutionWork[]) {
  const onOpen = vi.fn();
  const rendered = render(<VendorAssignmentList items={items} onOpen={onOpen} />);
  return { onOpen, ...rendered };
}

describe("vendor assignment list", () => {
  it("preserves tracking setup requirements instead of advertising acknowledgement", () => {
    show([{ ...executionFixture, status: "assigned", tracking: "setup_required", allowedActions: [] }]);
    expect(screen.getByText("Tracking setup required")).toBeVisible();
    expect(screen.queryByText("Awaiting Acknowledgement")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^View Work:/ })).toBeVisible();
  });

  it("continues numbering and labels proposed dates without confirming them", () => {
    render(<VendorAssignmentList items={[{ ...executionFixture, schedule: null, proposedSchedule: { startDate: "2026-10-10", finishDate: "2026-10-25", reason: "Proposed" } }]} offset={25} onOpen={vi.fn()} />);
    expect(screen.getByRole("cell", { name: "26" })).toBeVisible();
    expect(screen.getByText("25 Oct 2026")).toBeVisible();
    expect(screen.getByText("(Scheduled, not confirmed)")).toBeVisible();
  });

  it("maps only site verification to the reference's Site Settled label", () => {
    show([{ ...executionFixture, status: "site_verified", allowedActions: [], canSubmitToClient: false }]);
    expect(screen.getByText("Site Settled")).toBeVisible();
    expect(screen.getByText("Project Manager verification recorded")).toBeVisible();
    expect(screen.getByRole("button", { name: /^View Work:/ })).toHaveClass("vendor-reference__view");
    expect(screen.queryByText("Client accepted")).not.toBeInTheDocument();
  });

  it("keeps required acknowledgement as an action opening the work detail", async () => {
    const user = userEvent.setup();
    const { onOpen } = show([{ ...executionFixture, status: "assigned", schedule: null, allowedActions: ["acknowledge"] }]);
    expect(screen.getByText("Awaiting Acknowledgement")).toBeVisible();
    expect(screen.getByText("Not Confirmed")).toBeVisible();
    const action = screen.getByRole("button", { name: /^Acknowledge Work:/ });
    expect(action).toHaveClass("vendor-reference__primary");
    await user.click(action);
    expect(onOpen).toHaveBeenCalledWith(executionFixture.id);
  });

  it("keeps priority overdue visible independently of the scheduled finish", () => {
    render(<VendorAssignmentList items={[{ ...executionFixture, flags: [], priorityDeadline: {
      priority: "p1", timezone: "Asia/Kolkata", startedAt: "2026-10-01T09:00:00Z", originalDueAt: "2026-10-03T09:00:00Z", completedAt: null, status: "overdue"
    } }]} onOpen={vi.fn()} />);
    expect(screen.getByText(/P1 · Due/)).toHaveTextContent("Overdue");
    expect(screen.getByText(/P1 · Due/).querySelector("time")).toHaveAttribute("datetime", "2026-10-03T09:00:00Z");
  });

  it("keeps same-name assignments distinct with one detail action per assignment", async () => {
    const user = userEvent.setup();
    const second = { ...executionFixture, id: "work-two", projectId: "project-two", projectNumber: "Lisno000027", orderId: "order-two", orderNumber: "PO-205" };
    const { onOpen, container } = show([{ ...executionFixture, projectNumber: "Lisno000011" }, second]);
    expect(screen.getAllByRole("button")).toHaveLength(2);
    expect(screen.getAllByRole("columnheader").map(heading => heading.textContent)).toEqual(["#", "Work (Main Line)", "Location / Scope", "Execution Status", "Due Date", "Action"]);
    const button = screen.getByRole("button", { name: /Update Work: Oak wall panelling, PO-205, Living room, Oak residence, Lisno000027/ });
    const row = button.closest("tr")!;
    expect(within(row).getByText("Project ID: Lisno000027")).toBeVisible();
    expect(within(row).queryByText("PO-205")).not.toBeInTheDocument();
    await user.click(button);
    expect(onOpen).toHaveBeenCalledExactlyOnceWith("work-two");
    expect((await axe.run(container, { rules: { "color-contrast": { enabled: false } } })).violations).toEqual([]);
  });

  it("keeps reports in the detail and omits repeated workflow instructions", () => {
    show([{ ...executionFixture, latestNote: "Project Manager changed the schedule",
      latestVendorReport: { ...executionFixture.latestVendorReport!, note: "Frame installation completed today" } }]);
    expect(screen.queryByText("Frame installation completed today")).not.toBeInTheDocument();
    expect(screen.queryByText(/\d+%/)).not.toBeInTheDocument();
    expect(screen.queryByText("Project Manager changed the schedule")).not.toBeInTheDocument();
    expect(screen.queryByText(/Next step:|Workflow owner:/)).not.toBeInTheDocument();
    expect(screen.queryByRole("list", { name: "Workflow stages" })).not.toBeInTheDocument();
  });

  it("shows photo updates as In progress without a percentage", () => {
    show([{ ...executionFixture, progress: 0, latestVendorReport: { ...executionFixture.latestVendorReport!, updateType: "progress", progress: 0, note: "New site photos" } }]);
    expect(screen.getByText("In progress")).toBeVisible();
    expect(screen.queryByText("New site photos")).not.toBeInTheDocument();
    expect(screen.queryByText("Started working")).not.toBeInTheDocument();
    expect(screen.queryByText(/\d+%/)).not.toBeInTheDocument();
  });

  it("does not present prior-round reports, percentages or verification as current evidence", () => {
    show([{ ...executionFixture, status: "changes_requested", executionRound: 2, progress: 100,
      verification: { id: "old-verification", executionRound: 1, verifiedAt: "2026-10-08T08:00:00Z", verifiedById: "manager-one" } }]);
    expect(screen.getByText("Changes requested")).toBeVisible();
    expect(screen.queryByText("No update this round")).not.toBeInTheDocument();
    expect(screen.getByText("Fresh verification required")).toBeVisible();
    expect(screen.queryByText(/% reported|Site verified|Frame installed/)).not.toBeInTheDocument();
  });

  it("shows vendor completion with a separate pending verification cue", () => {
    show([{ ...executionFixture, status: "awaiting_verification", progress: 100, allowedActions: [] }]);
    expect(screen.getByText("Completed by vendor")).toBeVisible();
    expect(screen.getByText("Awaiting Project Manager verification")).toBeVisible();
    expect(screen.queryByText("Client accepted")).not.toBeInTheDocument();
  });

  it("keeps Client acceptance separate even when the returned owner remains vendor", () => {
    show([{ ...executionFixture, status: "awaiting_client", nextOwner: "vendor", allowedActions: [] }]);
    expect(screen.getByText("With Client")).toBeVisible();
    expect(screen.getByText("Awaiting Client acceptance")).toBeVisible();
    expect(screen.getAllByRole("button")).toHaveLength(1);
  });

  it("retains the vendor hold reason and reporting deadline", () => {
    show([{ ...executionFixture, status: "blocked", latestVendorReport: { ...executionFixture.latestVendorReport!, status: "blocked",
      reason: "The work area is locked", nextAction: "Project Manager to arrange access" } }]);
    expect(screen.getByText("On hold")).toBeVisible();
    expect(screen.getByText("Reason: The work area is locked")).toBeVisible();
    expect(screen.getByText("Next action: Project Manager to arrange access")).toBeVisible();
    expect(screen.getByText(/Update due .*Asia\/Kolkata/)).toBeVisible();
  });

  it("keeps proposed dates distinct from confirmed dates and preserves a staff hold", () => {
    show([{ ...executionFixture, hold: { reason: "Waiting for site clearance", startedAt: "2026-10-09T09:00:00Z", reviewDate: "2026-10-12" },
      allowedActions: [], proposedSchedule: { startDate: "2026-10-10", finishDate: "2026-10-25", reason: "Requested site access change" },
      daily: { ...executionFixture.daily, state: "exempt", dueAt: null } }]);
    expect(screen.getByText("On hold")).toBeVisible();
    expect(screen.getByText("Reason: Waiting for site clearance")).toBeVisible();
    expect(screen.getByText("18 Oct 2026")).toBeVisible();
    expect(screen.getByText("Proposed finish: 25 Oct 2026 · Awaiting confirmation")).toBeVisible();
    expect(screen.getByText("Hold review: 12 Oct 2026")).toBeVisible();
    expect(screen.queryByText("No update due")).not.toBeInTheDocument();
  });

  it("shows backend overdue signals beside the saved deadline", () => {
    show([{ ...executionFixture, flags: ["overdue"], daily: { ...executionFixture.daily, state: "missing" } }]);
    expect(screen.getByText("Work overdue")).toBeVisible();
    expect(screen.getByText(/Update overdue .*Asia\/Kolkata/)).toBeVisible();
    expect(screen.getByRole("button", { name: /^Update Work:/ })).toBeVisible();
  });

  it("keeps source-unavailable assignments inspectable without advertising an update", () => {
    show([{ ...executionFixture, sourceAvailable: false, allowedActions: [] }]);
    expect(screen.queryByText("Configuration link unavailable")).not.toBeInTheDocument();
    expect(screen.getAllByRole("button")).toHaveLength(1);
    expect(screen.getByRole("button", { name: /^View Work: / })).toBeVisible();
  });
});
