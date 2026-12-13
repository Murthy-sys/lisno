import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useNavigate } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithQuery } from "../../test/render";
import { executionFixture } from "./executionTestFixtures";
import { executionApi, type ExecutionReport, type ExecutionWork } from "./executionApi";
import { ExecutionReportReview } from "./ExecutionReportReview";
vi.mock("../../auth/AuthProvider", () => ({ useAuth: () => ({ user: { id: "manager-one" }, authorization: null }) }));
vi.mock("../vendor/VendorWorkPhotos", () => ({ VendorWorkPhotos: ({ imageIds }: { imageIds: string[] }) => <p>Evidence: {imageIds.join(", ") || "none"}</p> }));
const saved = vi.fn(async () => {});
const dirty = vi.fn();
const busy = vi.fn();
const report = (id = "report-one"): ExecutionReport => ({ eventId: id, executionRound: 1, reportedAt: "2026-10-08T09:00:00Z", note: "Installed the ceiling frame", reason: null, nextAction: "Install panels", progress: 40, status: "in_progress", imageIds: ["report-photo"], review: { state: "pending", revision: 0, history: [] }, allowedActions: ["approve_report", "query_report"] });
const work: ExecutionWork = { ...executionFixture, latestVendorReport: report(), reportReviewCounts: { pending: 1, queried: 1, replyPending: 0 }, imageIds: ["report-photo", "new-photo"] };
function ui(vendor = false, disabled = false) { return <MemoryRouter><ExecutionReportReview work={work} vendor={vendor} disabled={disabled} onSaved={saved} onDirty={dirty} onBusy={busy} /></MemoryRouter>; }
function OpenAnotherReport() { const navigate = useNavigate(); return <button onClick={() => navigate("/?report=report-b")}>Open notification report B</button>; }
function routeUi() { return <MemoryRouter initialEntries={["/?report=report-a"]}><OpenAnotherReport /><ExecutionReportReview work={work} vendor={false} disabled={false} onSaved={saved} onDirty={dirty} onBusy={busy} /></MemoryRouter>; }
beforeEach(() => {
  vi.restoreAllMocks(); saved.mockClear(); dirty.mockClear(); busy.mockClear();
  vi.spyOn(executionApi, "reports").mockImplementation(async (_id, query) => ({ items: query?.reportId ? [report(query.reportId)] : [report("older-report")], total: 1, limit: 5, offset: 0 }));
});
describe("report-specific progress review", () => {
  it("approves exact report and revision without completion commands", async () => {
    const command = vi.spyOn(executionApi, "staffCommand").mockResolvedValue(work);
    renderWithQuery(ui());
    expect(await screen.findByText("Evidence: report-photo")).toBeVisible();
    expect(screen.queryByText("Evidence: report-photo, new-photo")).not.toBeInTheDocument();
    await userEvent.click(await screen.findByRole("button", { name: "Approve update" }));
    await userEvent.click(within(screen.getByRole("form", { name: "Respond to progress report" })).getByRole("button", { name: "Approve update" }));
    await waitFor(() => expect(command).toHaveBeenCalledWith(work.projectId, work.id, expect.objectContaining({ action: "approve_report", reportId: "report-one", expectedVersion: 4, expectedReportRevision: 0 })));
    expect(command.mock.calls[0][2]).not.toHaveProperty("submissionId");
  });
  it("keeps older queries discoverable and sends the selected report query", async () => {
    const command = vi.spyOn(executionApi, "staffCommand").mockResolvedValue(work);
    renderWithQuery(ui());
    const list = await screen.findByRole("button", { name: /8 Oct 2026.*Pending review/ });
    await userEvent.click(list);
    await waitFor(() => expect(executionApi.reports).toHaveBeenCalledWith(work.id, { reportId: "older-report" }, expect.anything()));
    await userEvent.click(await screen.findByRole("button", { name: "Raise query" }));
    expect(screen.getByLabelText(/What needs clarification/)).toHaveFocus();
    await userEvent.type(screen.getByLabelText(/What needs clarification/), "Show the fixing spacing at the corner");
    await userEvent.click(within(screen.getByRole("form")).getByRole("button", { name: "Raise query" }));
    await waitFor(() => expect(command).toHaveBeenCalledWith(work.projectId, work.id, expect.objectContaining({ action: "query_report", reportId: "older-report", note: "Show the fixing spacing at the corner" })));
  });
  it("preserves a failed reply and retries the same idempotency key with selected evidence", async () => {
    const queried = { ...report(), allowedActions: ["reply_report"] as const, review: { state: "queried" as const, revision: 1, history: [{ action: "query_report" as const, actorId: "manager-one", occurredAt: "2026-10-08T10:00:00Z", note: "Show the corner", imageIds: [], revision: 1 }] } };
    vi.mocked(executionApi.reports).mockResolvedValue({ items: [{ ...queried, allowedActions: [...queried.allowedActions] }], total: 1, limit: 5, offset: 0 });
    const command = vi.spyOn(executionApi, "vendorCommand").mockRejectedValue(new Error("offline"));
    renderWithQuery(ui(true));
    await userEvent.click(await screen.findByRole("button", { name: "Reply to query" }));
    await userEvent.type(screen.getByLabelText(/Your response/), "The corner spacing is 300 mm");
    await userEvent.click(screen.getByRole("checkbox", { name: "Include photo 2" }));
    await userEvent.click(screen.getByRole("button", { name: "Send reply" }));
    await screen.findByText("The report response could not be saved. Your inputs are preserved.");
    expect(screen.getByLabelText(/Your response/)).toHaveValue("The corner spacing is 300 mm");
    await userEvent.click(screen.getByRole("button", { name: "Send reply" }));
    await waitFor(() => expect(command).toHaveBeenCalledTimes(2));
    expect(command.mock.calls[0][1]).toMatchObject({ action: "reply_report", expectedReportRevision: 1, imageIds: ["new-photo"] });
    expect(command.mock.calls[0][1].idempotencyKey).toBe(command.mock.calls[1][1].idempotencyKey);
  });
  it("does not fetch or expose report data while assignment access is unavailable", () => {
    renderWithQuery(ui(false, true));
    expect(executionApi.reports).not.toHaveBeenCalled();
    expect(screen.queryByText("Installed the ceiling frame")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Approve update" })).not.toBeInTheDocument();
  });
  it("switches a clean same-assignment panel to the report in a new notification URL", async () => {
    const command = vi.spyOn(executionApi, "staffCommand").mockResolvedValue(work);
    renderWithQuery(routeUi());
    await screen.findByRole("button", { name: "Approve update" });
    await userEvent.click(screen.getByRole("button", { name: "Open notification report B" }));
    await waitFor(() => expect(executionApi.reports).toHaveBeenCalledWith(work.id, { reportId: "report-b" }, expect.anything()));
    await userEvent.click(await screen.findByRole("button", { name: "Approve update" }));
    await userEvent.click(within(screen.getByRole("form")).getByRole("button", { name: "Approve update" }));
    await waitFor(() => expect(command).toHaveBeenCalledWith(work.projectId, work.id, expect.objectContaining({ reportId: "report-b" })));
  });
  it("preserves a dirty response until explicit discard when another report URL opens", async () => {
    renderWithQuery(routeUi());
    await userEvent.click(await screen.findByRole("button", { name: "Raise query" }));
    await userEvent.type(screen.getByLabelText(/What needs clarification/), "Keep this question for report A");
    await userEvent.click(screen.getByRole("button", { name: "Open notification report B" }));
    expect(await screen.findByRole("alertdialog", { name: "Open another report?" })).toBeVisible();
    expect(executionApi.reports).not.toHaveBeenCalledWith(work.id, { reportId: "report-b" }, expect.anything());
    await userEvent.click(screen.getByRole("button", { name: "Keep editing this report" }));
    expect(screen.getByLabelText(/What needs clarification/)).toHaveValue("Keep this question for report A");
    await userEvent.click(screen.getByRole("button", { name: "Open notification report B" }));
    await userEvent.click(await screen.findByRole("button", { name: "Discard response and open report" }));
    await waitFor(() => expect(executionApi.reports).toHaveBeenCalledWith(work.id, { reportId: "report-b" }, expect.anything()));
    expect(screen.queryByRole("form", { name: "Respond to progress report" })).not.toBeInTheDocument();
  });

});
