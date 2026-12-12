import { render as rtlRender, screen, waitFor } from "@testing-library/react";
import type { ReactElement } from "react";
import { MemoryRouter } from "react-router-dom";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { PMWorkflowView } from "../../../../shared/projects/managerWorkflow";
import { PMWorkflowChecks, PMWorkflowDecisionForm, PMWorkflowQueries } from "./PMWorkflowForms";

vi.mock("./PMVendorPanel", () => ({ PMEvidenceLinks: () => null }));
const render = (ui: ReactElement) => rtlRender(ui, { wrapper: MemoryRouter });
function view(overrides: Partial<PMWorkflowView> = {}): PMWorkflowView {
  return { projectId: "project-one", version: 1, sourceToken: "a".repeat(64), serverNow: "2026-12-12T10:00:00Z", availability: "available", historical: false,
    plan: null, originalPlan: null, planHistory: [], calendar: { version: 0, timezone: "Asia/Kolkata", excludedWeekdays: [0, 6], holidays: [], updatedAt: null, updatedById: null }, suggestedStartDate: null, suggestedTotalDays: null, deadlineWarnings: [], stages: [],
    handover: { available: true, submittedVersion: 2, sourceToken: "b".repeat(64), submittedBy: "Designer", submittedAt: "2026-12-11T10:00:00Z", procurementAcknowledgedBy: null, procurementAcknowledgedAt: null, checks: [], documents: [], scope: [], blockers: [], acknowledgement: null },
    checks: [{ id: "inspection-physical", section: "inspection", label: "Physical site inspection", required: true, answer: null, remarks: "", evidenceIds: [], actorId: null, recordedAt: null }], readiness: null, signoff: null, queries: [], people: [{ id: "pm-one", name: "Manager One", role: "site_manager" }], allowedActions: ["save_checks", "acknowledge_handover", "acknowledge_readiness", "sign_off", "create_query", "act_query"], approvals: [], history: [], ...overrides };
}

describe("PM workflow forms", () => {
  it("requires deliberate handover acknowledgement and submits no Procurement decision", async () => {
    const submit = vi.fn().mockResolvedValue(undefined); const user = userEvent.setup();
    render(<PMWorkflowDecisionForm view={view()} action="acknowledge_handover" disabled={false} submit={submit} />);
    expect(screen.getByRole("button", { name: "Acknowledge design handover" })).toBeDisabled();
    await user.type(screen.getByRole("textbox", { name: "Acknowledgement comments" }), "Reviewed drawings");
    await user.click(screen.getByRole("checkbox")); await user.click(screen.getByRole("button", { name: "Acknowledge design handover" }));
    expect(submit).toHaveBeenCalledWith({ action: "acknowledge_handover", comments: "Reviewed drawings" });
    expect(await screen.findByRole("status")).toHaveTextContent("Decision recorded");
  });
  it("keeps a failed sign-off draft and blocks stale source submission", async () => {
    const submit = vi.fn().mockRejectedValue(new Error("New snag requires verification")); const user = userEvent.setup(); const first = view();
    const rendered = render(<PMWorkflowDecisionForm view={first} action="sign_off" disabled={false} submit={submit} />);
    await user.type(screen.getByRole("textbox", { name: "Sign-off comments" }), "Inspected every finish"); await user.click(screen.getByRole("checkbox"));
    await user.click(screen.getByRole("button", { name: "Complete Project Manager sign-off" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("New snag requires verification");
    expect(screen.getByRole("textbox")).toHaveValue("Inspected every finish");
    rendered.rerender(<PMWorkflowDecisionForm view={{ ...first, version: 2 }} action="sign_off" disabled={false} submit={submit} />);
    expect(screen.getByRole("button", { name: "Complete Project Manager sign-off" })).toBeDisabled();
    expect(screen.getByRole("textbox")).toHaveValue("Inspected every finish");
  });
  it("saves a partial checklist independently and retains remarks after a failed save", async () => {
    const submit = vi.fn().mockRejectedValue(new Error("Please refresh")); const user = userEvent.setup();
    render(<PMWorkflowChecks view={view()} sections={["inspection", "mobilization"]} submit={submit} disabled={false} />);
    await user.click(screen.getByText("Physical site inspection · Not recorded"));
    await user.selectOptions(screen.getByRole("combobox", { name: "Physical site inspection (required)" }), "fail");
    await user.type(screen.getByRole("textbox", { name: "Remarks for Physical site inspection" }), "Access gate is locked");
    await user.click(screen.getByRole("button", { name: "Save checklist" }));
    expect(submit).toHaveBeenCalledWith({ action: "save_checks", answers: [{ id: "inspection-physical", answer: "fail", remarks: "Access gate is locked", evidenceIds: [] }] });
    expect(await screen.findByRole("alert")).toHaveTextContent("Please refresh");
    expect(screen.getByRole("textbox")).toHaveValue("Access gate is locked");
  });
  it("creates a mandatory assigned query without creating procurement artifacts", async () => {
    const submit = vi.fn().mockResolvedValue(undefined); const user = userEvent.setup();
    render(<PMWorkflowQueries view={view()} disabled={false} submit={submit} />);
    await user.click(screen.getByRole("button", { name: "Raise query" }));
    await user.type(screen.getByRole("textbox", { name: "Query title" }), "Verify beam clearance");
    await user.type(screen.getByRole("textbox", { name: "Description" }), "Please confirm the ceiling offset");
    await user.selectOptions(screen.getByRole("combobox", { name: "Assigned to" }), "pm-one");
    await user.selectOptions(screen.getByRole("combobox", { name: "Category" }), "design_clarification");
    await user.click(screen.getByRole("button", { name: "Create query" }));
    await waitFor(() => expect(submit).toHaveBeenCalledOnce());
    expect(submit.mock.calls[0][0]).toMatchObject({ action: "create_query", recordId: expect.stringMatching(/^pm-query-/), title: "Verify beam clearance", assignedToId: "pm-one", category: "design_clarification", mandatory: true, dependencyIds: [], sourceId: null });
  });
  it("submits only changed checklist answers and does not repeat a saved inspection", async () => {
    const submit = vi.fn().mockResolvedValue(undefined); const user = userEvent.setup(); const current = view();
    current.checks.push({ ...current.checks[0], id: "inspection-existing", label: "Existing inspection", answer: "pass", remarks: "Previously inspected", recordedAt: "2026-12-10T10:00:00Z" });
    render(<PMWorkflowChecks view={current} sections={["inspection"]} submit={submit} disabled={false} />);
    await user.click(screen.getByText("Physical site inspection · Not recorded"));
    await user.selectOptions(screen.getByRole("combobox", { name: "Physical site inspection (required)" }), "pass");
    await user.click(screen.getByRole("button", { name: "Save checklist" }));
    expect(submit).toHaveBeenCalledWith({ action: "save_checks", answers: [{ id: "inspection-physical", answer: "pass", remarks: "", evidenceIds: [] }] });
  });
  it("resolves the exact query version with required remarks and respects disabled state", async () => {
    const submit = vi.fn().mockResolvedValue(undefined); const user = userEvent.setup();
    const current = view({ queries: [{ id: "query-one", version: 3, title: "Beam offset", description: "Confirm dimensions", category: "design_clarification", raisedById: "pm-one", assignedToId: "pm-one", priority: "high", mandatory: true, status: "open", evidenceIds: [], dependencyIds: [], sourceId: null, resolutionRemarks: null, createdAt: "2026-12-12T10:00:00Z", resolvedAt: null }] });
    const rendered = render(<PMWorkflowQueries view={current} submit={submit} disabled={true} />);
    expect(screen.getByRole("button", { name: "Update query: Beam offset" })).toBeDisabled();
    rendered.rerender(<PMWorkflowQueries view={current} submit={submit} disabled={false} />);
    await user.click(screen.getByRole("button", { name: "Update query: Beam offset" }));
    await user.selectOptions(screen.getByRole("combobox", { name: "Query status" }), "resolved");
    await user.type(screen.getByRole("textbox", { name: "Resolution / update remarks" }), "Designer confirmed the measurement");
    await user.click(screen.getByRole("button", { name: "Save query update" }));
    expect(submit).toHaveBeenCalledWith({ action: "act_query", queryId: "query-one", queryVersion: 3, status: "resolved", remarks: "Designer confirmed the measurement", assignedToId: "pm-one", evidenceIds: [] });
  });
  it("does not expose a decision action omitted by the backend", () => {
    render(<PMWorkflowDecisionForm view={view({ allowedActions: [] })} action="sign_off" submit={vi.fn()} disabled={false} />);
    expect(screen.queryByRole("button", { name: "Complete Project Manager sign-off" })).not.toBeInTheDocument();
    expect(screen.getByText(/Complete the required stage conditions/)).toBeVisible();
  });
  it("focuses only the query named by the notification link", () => {
    const item = { id: "query-one", version: 3, title: "Beam offset", description: "Confirm dimensions", category: "design_clarification" as const, raisedById: "pm-one", assignedToId: "pm-one", priority: "high" as const, mandatory: true, status: "open" as const, evidenceIds: [], dependencyIds: [], sourceId: null, resolutionRemarks: null, createdAt: "2026-12-12T10:00:00Z", resolvedAt: null };
    rtlRender(<MemoryRouter initialEntries={["/projects/project-one/execution?stage=execution&query=query-two"]}><PMWorkflowQueries view={view({ queries: [item, { ...item, id: "query-two", title: "Tile delivery" }] })} submit={vi.fn()} disabled={false} /></MemoryRouter>);
    const target = screen.getByRole("article", { name: "Tile delivery" });
    expect(target).toHaveAttribute("id", "pm-query-query-two");
    expect(target).toHaveFocus();
    expect(screen.getByRole("article", { name: "Beam offset" })).not.toHaveAttribute("data-targeted");
  });
  it("explains an unavailable targeted query without focusing a different record", () => {
    rtlRender(<MemoryRouter initialEntries={["/projects/project-one/execution?query=unavailable"]}><PMWorkflowQueries view={view()} submit={vi.fn()} disabled={false} /></MemoryRouter>);
    expect(screen.getByRole("status")).toHaveTextContent("requested query is no longer available");
  });
});
