import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { http, HttpResponse } from "msw";
import { describe, expect, it, vi } from "vitest";
import { renderWithQuery } from "../../test/render";
import { server } from "../../test/server";
import { lifecycleFixtures } from "../procurement/lifecycle/lifecycleFixtures.test-support";
import { AssignedInspectionPage } from "./AssignedInspectionPage";
vi.mock("../../auth/AuthProvider", () => ({ useAuth: () => ({ user: { id: "designer-a", role: "designer" } }) }));
const path = "/api/v1/inspector/projects/project-a/procurement-lifecycle";
const scope = { id: "scope-a", projectId: "project-a", estimateId: "estimate-a", estimateVersion: 1, estimateReviewRoundId: null, sourceLineItemKey: "line-a", mainLineId: "main-a", basketId: "basket-a", itemName: "Royal Emulsion", roomId: "room-a", roomName: "Kitchen" };
function fixture() {
  const data = lifecycleFixtures();
  data.summary.source.itemScopes = [scope];
  data.summary.source.items = data.summary.source.items.slice(0, 1).map(item => ({ ...item, scopeId: scope.id }));
  data.inspections.scope = scope;
  data.inspections.plan = null;
  data.inspections.schedule = { id: "schedule-a", version: 1, intervalDays: 2, ownerId: "designer-a", timezone: "Asia/Kolkata", state: "scheduled", nextTask: { id: "task-a", dueDate: "2026-12-11", originalDueDate: "2026-12-11" }, latestVisitId: null };
  data.inspections.allowedActions = ["record_scheduled"];
  server.use(http.get(path, ({ request }) => new URL(request.url).searchParams.get("scopeId") === scope.id ? HttpResponse.json({ data: data.summary }) : new HttpResponse(null, { status: 400 })), http.get(`${path}/inspections`, () => HttpResponse.json({ data: data.inspections })));
  return data;
}
function show(search = "?inspectionScope=scope-a&inspectionTask=task-a&inspectionSchedule=schedule-a") { return renderWithQuery(<MemoryRouter initialEntries={[`/projects/project-a/inspections${search}`]}><Routes><Route path="/projects/:projectId/inspections" element={<AssignedInspectionPage />} /></Routes></MemoryRouter>); }
describe("assigned inspector page", () => {
  it("shows a Designer only the exact assigned Main Line and recording form", async () => {
    fixture(); show();
    expect(await screen.findByRole("heading", { name: "Royal Emulsion" })).toBeVisible();
    expect(screen.getByRole("textbox", { name: "Inspection notes" })).toBeVisible();
    expect(screen.queryByRole("combobox", { name: "Main Line inspection" })).not.toBeInTheDocument();
  });
  it("rejects a sibling scope in the summary instead of displaying it", async () => {
    const data = fixture(); data.summary.source.items[0]!.scopeId = "sibling"; show();
    expect(await screen.findByRole("alert")).toHaveTextContent("inspection context is unavailable");
    expect(screen.queryByRole("textbox", { name: "Inspection notes" })).not.toBeInTheDocument();
  });
  it("keeps stale task links read-only until the current task is selected", async () => {
    fixture(); show("?inspectionScope=scope-a&inspectionTask=old");
    expect(await screen.findByText("This inspection task is no longer current.")).toBeVisible();
    expect(screen.queryByRole("textbox", { name: "Inspection notes" })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Open current inspection" }));
    expect(await screen.findByRole("textbox", { name: "Inspection notes" })).toBeVisible();
  });
  it("does not permit a former owner to record even if a stale action is present", async () => {
    const data = fixture(); data.inspections.schedule!.ownerId = "another"; show();
    expect(await screen.findByText(/Inspection recording is unavailable/)).toBeVisible();
    expect(screen.queryByRole("button", { name: "Submit inspection" })).not.toBeInTheDocument();
  });
});
