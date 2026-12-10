import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { renderWithQuery } from "../../../test/render";
import { server } from "../../../test/server";
import { lifecycleFixtures } from "./lifecycleFixtures.test-support";
import { InspectionFollowup } from "./InspectionsPanel";
function fixture() {
  const data = lifecycleFixtures().inspections;
  data.schedule = { id: "schedule-a", version: 4, intervalDays: 2, ownerId: "pm-a", timezone: "Asia/Kolkata", state: "overdue", nextTask: { id: "task-a", dueDate: "2026-12-08", originalDueDate: "2026-12-08" }, latestVisitId: null };
  data.ownerChoices = [{ id: "pm-a", name: "Assigned PM", role: "site_manager" }, { id: "designer-a", name: "Assigned Designer", role: "designer" }];
  data.allowedActions = ["remind_inspector", "escalate_inspection", "reassign_inspector"];
  data.followup = { obligation: { state: "required", reason: null, completedAt: null, reopenedAt: null, verificationIds: [] }, setupRequired: false, lastReminderAt: null, lastEscalatedAt: null, history: [] };
  return data;
}
function show(data = fixture()) { return renderWithQuery(<MemoryRouter><InspectionFollowup projectId="project-a" actorId="buyer" scopeId="scope-a" data={data} /></MemoryRouter>); }
describe("inspection follow-up", () => {
  it("posts reminders with source, task, scope, schedule version and idempotency", async () => {
    let body: Record<string, unknown> | undefined;
    server.use(http.post("/api/v1/procurement/projects/project-a/lifecycle/inspection-schedule/remind", async ({ request }) => { body = await request.json() as Record<string, unknown>; return HttpResponse.json({ data: { id: "event-a" } }); }));
    show(); await userEvent.click(screen.getByRole("button", { name: "Remind inspector" }));
    await waitFor(() => expect(body).toMatchObject({ expectedVersion: 4, taskId: "task-a", scopeId: "scope-a", idempotencyKey: expect.any(String) }));
  });
  it("offers only eligible alternate inspectors and retains the deadline in the request", async () => {
    let body: Record<string, unknown> | undefined;
    server.use(http.post("/api/v1/procurement/projects/project-a/lifecycle/inspection-schedule/reassign", async ({ request }) => { body = await request.json() as Record<string, unknown>; return HttpResponse.json({ data: { id: "event-b" } }); }));
    show(); await userEvent.click(screen.getByRole("button", { name: "Reassign inspector" }));
    expect(screen.getByText("The original inspection deadline will remain unchanged.")).toBeVisible();
    await userEvent.selectOptions(screen.getByRole("combobox", { name: "Alternate inspector" }), "designer-a");
    await userEvent.type(screen.getByRole("textbox", { name: "Follow-up reason" }), "PM unavailable");
    await userEvent.click(screen.getByRole("button", { name: "Save reassignment" }));
    await waitFor(() => expect(body).toMatchObject({ ownerId: "designer-a", reason: "PM unavailable", taskId: "task-a", expectedVersion: 4 }));
    expect(body).not.toHaveProperty("dueDate");
  });
  it("does not manufacture escalation availability before the server permits it", () => {
    const data = fixture(); data.allowedActions = ["remind_inspector"]; show(data);
    expect(screen.queryByRole("button", { name: "Escalate inspection" })).not.toBeInTheDocument();
  });
  it("explains verified completion without presenting stale follow-up actions", () => {
    const data = fixture(); data.followup!.obligation.state = "completed"; data.allowedActions = []; show(data);
    expect(screen.getByText(/Inspection reminders have stopped/)).toBeVisible();
    expect(screen.queryByRole("button", { name: "Remind inspector" })).not.toBeInTheDocument();
  });
});
