import { fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { http, HttpResponse } from "msw";
import { describe, expect, it, vi } from "vitest";
import axe from "axe-core";
import { apiClient } from "../../api/client";
import { renderWithQuery } from "../../test/render";
import { server } from "../../test/server";
import { lifecycleFixtures } from "../procurement/lifecycle/lifecycleFixtures.test-support";
import { ReadEvidence } from "../procurement/lifecycle/LifecycleShared";
import { PMScheduledInspection } from "./PMScheduledInspection";

vi.mock("../../auth/AuthProvider", () => ({ useAuth: () => ({ user: { id: "pm-a", role: "site_manager" } }) }));
const path = "/api/v1/pm/projects/project-a/procurement-lifecycle";
function fixture() {
  const data = lifecycleFixtures();
  data.summary.state = null;
  data.inspections.plan = null;
  data.inspections.allowedActions = ["record_scheduled"];
  data.inspections.schedule = { version: 2, intervalDays: 2, ownerId: "pm-a", timezone: "Asia/Kolkata", state: "scheduled", nextTask: { id: "task-current", dueDate: "2026-12-10", originalDueDate: "2026-12-10" }, latestVisitId: null };
  server.use(http.get(path, () => HttpResponse.json({ data: data.summary })), http.get(`${path}/inspections`, () => HttpResponse.json({ data: data.inspections })));
  return data;
}
function show(search = "") { return renderWithQuery(<MemoryRouter initialEntries={[`/${search}`]}><PMScheduledInspection projectId="project-a" /></MemoryRouter>); }

describe("PM scheduled inspection form", () => {
  it("keeps readonly evidence upload controls inside the hidden picker label", () => {
    const view = renderWithQuery(<ReadEvidence projectId="project-a" actorId="pm-a" audience="pm" ids={["photo-a"]} entityId="visit-a" purpose="inspection" />);
    const input = screen.getByLabelText("Evidence files");
    expect(input).toBeDisabled();
    // This structure is required by the shared readonly evidence CSS selector.
    expect(view.container.querySelector(".lc-evidence > label > input:disabled")).toBe(input);
    expect(screen.getByRole("button", { name: "Evidence 1" })).toBeVisible();
    expect(screen.queryByRole("button", { name: /Remove evidence/ })).not.toBeInTheDocument();
  });

  it.each([
    ["missing", "No inspection schedule has been configured"],
    ["pending_issue", "after a work order is issued"],
    ["reassignment_required", "owner needs reassignment"],
    ["completed", "Inspections are complete"],
    ["owner", "assigned to another person"],
    ["source", "issued work items are unavailable"],
    ["denied", "not currently available for this account"]
  ])("explains %s without granting recording permission", async (state, message) => {
    const data = fixture(); data.inspections.allowedActions = [];
    if (state === "missing") data.inspections.schedule = null;
    else if (state === "owner") data.inspections.schedule!.ownerId = "other-pm";
    else if (state === "source") data.summary.source.available = false;
    else if (state !== "denied") data.inspections.schedule!.state = state as "pending_issue" | "reassignment_required" | "completed";
    show();
    expect(await screen.findByText(new RegExp(message))).toBeVisible();
    expect(screen.queryByRole("button", { name: "Submit inspection" })).not.toBeInTheDocument();
  });

  it("opens the current form from an outdated task link", async () => {
    fixture(); const user = userEvent.setup(); show("?inspectionTask=old-task&tab=quality");
    expect(await screen.findByText("This inspection task is no longer current.")).toBeVisible();
    expect(screen.queryByRole("textbox", { name: "Inspection notes" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Open current inspection" }));
    expect(await screen.findByRole("textbox", { name: "Inspection notes" })).toBeVisible();
  });

  it("reveals delay fields only when selected and submits their values without an image", async () => {
    fixture(); const user = userEvent.setup(); let recorded: Record<string, unknown> | undefined;
    server.use(http.post(`${path}/inspections`, async ({ request }) => {
      recorded = await request.json() as Record<string, unknown>;
      return HttpResponse.json({ data: { id: recorded.visitId } });
    }));
    show();
    await screen.findByRole("textbox", { name: "Inspection notes" });
    expect(screen.getByLabelText("Actual inspection time")).toBeRequired();
    expect(screen.queryByRole("textbox", { name: "Delay reason" })).not.toBeInTheDocument();
    const delayed = screen.getByRole("switch", { name: "Delay or blocked work" });
    expect(delayed).not.toBeChecked();
    await user.click(delayed);
    await user.type(screen.getByRole("textbox", { name: "Delay reason" }), "Delivery delayed");
    await user.type(screen.getByRole("textbox", { name: "Responsible party" }), "Vendor");
    await user.type(screen.getByRole("textbox", { name: "Recovery action" }), "Expedite delivery");
    await user.type(screen.getByLabelText("Expected recovery date"), "2026-12-12");
    await user.click(delayed);
    expect(screen.queryByRole("textbox", { name: "Delay reason" })).not.toBeInTheDocument();
    await user.click(delayed);
    expect(screen.getByRole("textbox", { name: "Delay reason" })).toHaveValue("Delivery delayed");
    await user.click(screen.getByRole("checkbox", { name: /Ceiling framework/ }));
    await user.type(screen.getByRole("textbox", { name: "Inspection notes" }), "Inspected framework at site.");
    await user.click(screen.getByRole("button", { name: "Submit inspection" }));
    await waitFor(() => expect(recorded).toMatchObject({ delayed: true, delayReason: "Delivery delayed",
      responsibleParty: "Vendor", recoveryAction: "Expedite delivery", recoveryDate: "2026-12-12", evidenceIds: [] }));
  });

  it("uploads an optional photo before allowing submit and links its evidence to the visit", async () => {
    fixture(); const user = userEvent.setup(); let recorded: Record<string, unknown> | undefined;
    let completeUpload!: (value: { items: { id: string; name: string }[] }) => void;
    const upload = vi.spyOn(apiClient, "postMultipartWithProgress").mockImplementation(() => new Promise(resolve => { completeUpload = resolve; }));
    server.use(http.post(`${path}/inspections`, async ({ request }) => { recorded = await request.json() as Record<string, unknown>; return HttpResponse.json({ data: { id: recorded.visitId } }); }));
    const view = show();
    try {
      await screen.findByRole("textbox", { name: "Inspection notes" });
      await user.click(screen.getByRole("checkbox", { name: /Ceiling framework/ }));
      await user.type(screen.getByRole("textbox", { name: "Inspection notes" }), "Checked installed framework.");
      await user.upload(screen.getByLabelText("Inspection images (optional)"), new File(["photo"], "inspection.png", { type: "image/png" }));
      expect(screen.getByRole("button", { name: "Submit inspection" })).toBeDisabled();
      expect(recorded).toBeUndefined();
      expect(screen.getByRole("button", { name: "Cancel" })).toBeDisabled();
      completeUpload({ items: [{ id: "photo-a", name: "inspection.png" }] });
      await waitFor(() => expect(screen.getByRole("button", { name: "Submit inspection" })).toBeEnabled());
      expect(await axe.run(view.container, { rules: { "color-contrast": { enabled: false } } })).toMatchObject({ violations: [] });
      const form = upload.mock.calls[0]![1] as FormData;
      await user.click(screen.getByRole("button", { name: "Submit inspection" }));
      await waitFor(() => expect(recorded).toMatchObject({ evidenceIds: ["photo-a"], taskId: "task-current", scheduleVersion: 2, expectedVersion: 0 }));
      expect(form.get("entityId")).toBe(recorded!.visitId);
    } finally { upload.mockRestore(); }
  });
  it("resets only the local draft on Cancel", async () => {
    fixture(); const user = userEvent.setup(); show();
    const notes = await screen.findByRole("textbox", { name: "Inspection notes" });
    await user.type(notes, "Unsaved inspection");
    await user.click(screen.getByRole("checkbox", { name: /Ceiling framework/ }));
    await user.click(screen.getByRole("switch", { name: "Delay or blocked work" }));
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.getByRole("textbox", { name: "Inspection notes" })).toHaveValue("");
    expect(screen.getByRole("checkbox", { name: /Ceiling framework/ })).not.toBeChecked();
    expect(screen.getByRole("switch", { name: "Delay or blocked work" })).not.toBeChecked();
  });

  it("uses the authenticated evidence upload for dropped files", async () => {
    fixture();
    const upload = vi.spyOn(apiClient, "postMultipartWithProgress").mockResolvedValue({ items: [{ id: "drop-a", name: "site.png" }] });
    try {
      show();
      const dropArea = await screen.findByLabelText("Inspection file drop area");
      fireEvent.drop(dropArea, { dataTransfer: { files: [new File(["photo"], "site.png", { type: "image/png" })] } });
      expect(await screen.findByRole("button", { name: "site.png" })).toBeVisible();
      expect(upload).toHaveBeenCalledOnce();
      const body = upload.mock.calls[0]![1] as FormData;
      expect(body.get("purpose")).toBe("inspection");
    } finally { upload.mockRestore(); }
  });

  it("records only the selected Main Line task and sends exact scope identity", async () => {
    const data = fixture(); const user = userEvent.setup(); let recorded: Record<string, unknown> | undefined;
    const item = data.summary.source.items[0]!;
    const scope = { id: "scope-ceiling", projectId: "project-a", estimateId: "estimate-a", estimateVersion: 2, estimateReviewRoundId: null, sourceLineItemKey: item.sourceLineItemKey, mainLineId: item.mainLineId, basketId: item.basketId, itemName: item.itemName, roomName: item.roomName, roomId: item.roomId };
    data.summary.source.itemScopes = [scope]; item.scopeId = scope.id;
    data.inspections.scope = scope; data.inspections.schedule!.scope = scope; data.inspections.schedule!.id = "inspection-schedule:scope-ceiling";
    server.use(http.post(`${path}/inspections`, async ({ request }) => { recorded = await request.json() as Record<string, unknown>; return HttpResponse.json({ data: { id: recorded.visitId } }); }));
    show("?inspectionScope=scope-ceiling&inspectionSchedule=inspection-schedule%3Ascope-ceiling&inspectionTask=task-current");
    await screen.findByRole("textbox", { name: "Inspection notes" });
    expect(screen.getAllByRole("checkbox")).toHaveLength(1);
    expect(screen.getByRole("checkbox", { name: /Ceiling framework/ })).toBeChecked();
    await user.type(screen.getByRole("textbox", { name: "Inspection notes" }), "Checked the selected Main Line only.");
    await user.click(screen.getByRole("button", { name: "Submit inspection" }));
    await waitFor(() => expect(recorded).toMatchObject({ scopeId: scope.id, taskId: "task-current", itemIds: [item.id], expectedVersion: 0, scheduleVersion: 2, slotId: null }));
  });

});
