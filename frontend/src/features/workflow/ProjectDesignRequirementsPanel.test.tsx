import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import axe from "axe-core";
import { ProjectDesignRequirementsPanel } from "./ProjectDesignRequirementsPanel";
import * as api from "./projectDesignRequirementsApi";
import type { ProjectDesignRequirements, ProjectDesignRequirement } from "./projectDesignRequirementsApi";
vi.mock("./projectDesignRequirementsApi", async (actual) => ({ ...await actual<typeof api>(), getProjectDesignRequirements: vi.fn(), actOnProjectDesignRequirement: vi.fn() }));
vi.mock("./useRefreshDesignWorkflow", () => ({ useRefreshDesignWorkflow: () => vi.fn().mockResolvedValue(undefined) }));
const row: ProjectDesignRequirement = { id: "entry-a", lineItemId: "estimate-line-a", mainLineId: "line-a", lineName: "Custom joinery", ruleKey: "designerPoApproval", label: "Designer PO approval", category: "po_approval", status: "pending", note: null, details: "Verify production readiness", checklist: [{ id: "point-a", text: "Verify selected finish" }], checkedPointIds: [], completedAt: null, completedById: null, deferredReason: null, dueAt: null, availableActions: ["approve"] };
const detail: ProjectDesignRequirements = { version: 3, sourceToken: "current-source", entries: [row], blockers: [], canReadInternal: true };
const linkedRow: ProjectDesignRequirement = { ...row, ruleKey: "physicalSampleApproval", category: "selection", materialSelectionId: "selection-a", checklist: [], availableActions: ["defer"] };
const linkedDetail: ProjectDesignRequirements = { ...detail, entries: [linkedRow], blockers: ["Material choice is pending."] };
const queryKey = api.projectDesignRequirementsKeys.detail("project-a", "designer-a:designer");
function setup(data = detail) {
  vi.mocked(api.getProjectDesignRequirements).mockResolvedValue(data);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return { ...render(<QueryClientProvider client={client}><ProjectDesignRequirementsPanel projectId="project-a" identity="designer-a:designer" /></QueryClientProvider>), client };
}
beforeEach(() => { vi.clearAllMocks(); vi.mocked(api.actOnProjectDesignRequirement).mockResolvedValue(detail); });
describe("project Design requirements", () => {
  it("hides the duplicate panel once only linked Material requirements are loaded", async () => {
    const { client } = setup(linkedDetail);
    await waitFor(() => expect(client.getQueryState(queryKey)?.status).toBe("success"));
    expect(screen.queryByRole("heading", { name: "Design requirements" })).not.toBeInTheDocument();
    expect(screen.queryByText("Physical Selection Sheet")).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Open material selection" })).not.toBeInTheDocument();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Defer to during-project selection" })).not.toBeInTheDocument();
    expect(screen.queryByText("No configured design requirements for the current estimate.")).not.toBeInTheDocument();
  });
  it.each([
    { name: "empty", entries: [] },
    { name: "material-only", entries: [linkedRow] },
    { name: "internal-only", entries: [row] }
  ])("renders no Client panel after a successful $name result", async ({ entries }) => {
    const { container } = setup({ ...detail, canReadInternal: false, entries });
    await waitFor(() => expect(container).toBeEmptyDOMElement());
    expect(api.getProjectDesignRequirements).toHaveBeenCalledWith("project-a");
  });
  it("keeps unrelated same-name rows and the complete project-wide blocker list", async () => {
    const user = userEvent.setup();
    setup({ ...detail, entries: [linkedRow, row], blockers: ["Material choice is pending.", "PO approval is pending."] });
    const summary = await screen.findByText("Project submission checks");
    expect(screen.getAllByRole("heading", { name: "Custom joinery" })).toHaveLength(1);
    expect(screen.getByRole("button", { name: "Approve" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Defer to during-project selection" })).not.toBeInTheDocument();
    await user.click(summary);
    expect(screen.getByText("These checks cover all project requirements, including Material selections.")).toBeVisible();
    expect(screen.getByText("Material choice is pending.")).toBeVisible();
    expect(screen.getByText("PO approval is pending.")).toBeVisible();
  });
  it("retains loading and empty responses instead of treating them as linked-only requirements", async () => {
    let finish!: (value: ProjectDesignRequirements) => void;
    vi.mocked(api.getProjectDesignRequirements).mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    setup();
    expect(screen.getByRole("status")).toHaveTextContent("Loading design requirements");
    await act(async () => { finish({ ...detail, entries: [] }); });
    expect(await screen.findByText("No configured design requirements for the current estimate.")).toBeVisible();
  });
  it("shows retry after a failed refresh of a previously hidden linked-only panel", async () => {
    const { client } = setup(linkedDetail);
    await waitFor(() => expect(client.getQueryState(queryKey)?.status).toBe("success"));
    vi.mocked(api.getProjectDesignRequirements).mockRejectedValueOnce(new Error("unavailable"));
    await act(async () => { await client.refetchQueries({ queryKey }); });
    expect(await screen.findByRole("alert")).toHaveTextContent("Design requirements could not be refreshed");
    expect(screen.getByRole("button", { name: "Retry requirements" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Defer to during-project selection" })).not.toBeInTheDocument();
  });
  it("retains uncertain mutation recovery when refreshed entries become linked-only", async () => {
    const user = userEvent.setup();
    vi.mocked(api.actOnProjectDesignRequirement).mockRejectedValueOnce(new Error("lost")).mockResolvedValueOnce(linkedDetail);
    const { client } = setup({ ...detail, entries: [{ ...row, checklist: [], availableActions: ["complete"] }] });
    await screen.findByRole("button", { name: "Mark complete" });
    await user.type(screen.getByLabelText(/Evidence or decision note/), "Verified");
    await user.click(screen.getByRole("button", { name: "Mark complete" }));
    await screen.findByRole("button", { name: "Retry saved action" });
    vi.mocked(api.getProjectDesignRequirements).mockResolvedValue(linkedDetail);
    await act(async () => { client.setQueryData(queryKey, linkedDetail); });
    await waitFor(() => expect(screen.queryByRole("button", { name: "Mark complete" })).not.toBeInTheDocument());
    await user.click(screen.getByRole("button", { name: "Retry saved action" }));
    await waitFor(() => expect(api.actOnProjectDesignRequirement).toHaveBeenCalledTimes(2));
    expect(vi.mocked(api.actOnProjectDesignRequirement).mock.calls[0]).toEqual(vi.mocked(api.actOnProjectDesignRequirement).mock.calls[1]);
    expect(await screen.findByRole("status")).toHaveTextContent("Design requirement updated.");
  });
  it("opens blocker details and keeps unlinked legacy physical-sample deferral validation", async () => {
    const user = userEvent.setup();
    setup({ ...detail, blockers: ["Choose a material before submitting this design."], entries: [{ ...linkedRow, materialSelectionId: undefined }] });
    const summary = await screen.findByText("Project submission checks");
    const disclosure = summary.closest("details")!;
    expect(disclosure).not.toHaveAttribute("open");
    await user.click(summary);
    expect(disclosure).toHaveAttribute("open");
    expect(screen.getByText("Choose a material before submitting this design.")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Defer to during-project selection" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Explain why this selection will be completed during the project.");
    expect(api.actOnProjectDesignRequirement).not.toHaveBeenCalled();
    await user.type(screen.getByLabelText(/Evidence or decision note/), "Review sample during site visit");
    await user.click(screen.getByRole("button", { name: "Defer to during-project selection" }));
    await waitFor(() => expect(api.actOnProjectDesignRequirement).toHaveBeenCalledWith("project-a", expect.objectContaining({ action: "defer", note: "Review sample during site visit", checkedPointIds: [] })));
  });
  it("requires notes and every current PO point; sends version and source token", async () => {
    const user = userEvent.setup(); const view = setup(); await screen.findByRole("button", { name: "Approve" });
    await user.click(screen.getByRole("button", { name: "Approve" })); expect(screen.getByRole("alert")).toHaveTextContent("Add an evidence");
    await user.type(screen.getByLabelText(/Evidence or decision note/), "Reviewed finish"); await user.click(screen.getByRole("button", { name: "Approve" })); expect(screen.getByRole("alert")).toHaveTextContent("Confirm every");
    await user.click(screen.getByLabelText("Verify selected finish")); await user.click(screen.getByRole("button", { name: "Approve" }));
    await waitFor(() => expect(api.actOnProjectDesignRequirement).toHaveBeenCalledWith("project-a", { expectedVersion: 3, sourceToken: "current-source", entryId: "entry-a", action: "approve", note: "Reviewed finish", checkedPointIds: ["point-a"], idempotencyKey: expect.any(String) }));
    expect((await axe.run(view.container, { rules: { "color-contrast": { enabled: false } } })).violations).toEqual([]);
  });
  it("reopens approved PO without resending approval points", async () => {
    const user = userEvent.setup(); setup({ ...detail, entries: [{ ...row, status: "approved", checkedPointIds: ["point-a"], availableActions: ["reopen"] }] });
    await screen.findByRole("button", { name: "Reopen" }); await user.type(screen.getByLabelText(/Evidence or decision note/), "Finish changed"); await user.click(screen.getByRole("button", { name: "Reopen" }));
    await waitFor(() => expect(api.actOnProjectDesignRequirement).toHaveBeenCalledWith("project-a", expect.objectContaining({ action: "reopen", checkedPointIds: [] })));
  });
  it("retries an unknown action with the identical command", async () => {
    const user = userEvent.setup(); vi.mocked(api.actOnProjectDesignRequirement).mockRejectedValueOnce(new Error("lost")).mockResolvedValueOnce(detail); setup({ ...detail, entries: [{ ...row, checklist: [], availableActions: ["complete"] }] });
    await screen.findByRole("button", { name: "Mark complete" }); await user.type(screen.getByLabelText(/Evidence or decision note/), "Verified"); await user.click(screen.getByRole("button", { name: "Mark complete" }));
    await user.click(await screen.findByRole("button", { name: "Retry saved action" })); await waitFor(() => expect(api.actOnProjectDesignRequirement).toHaveBeenCalledTimes(2)); expect(vi.mocked(api.actOnProjectDesignRequirement).mock.calls[0]).toEqual(vi.mocked(api.actOnProjectDesignRequirement).mock.calls[1]);
  });
  it("shows only the client selection and no internal PO points", async () => {
    setup({ ...detail, canReadInternal: false, entries: [linkedRow, row, { ...row, id: "finish-choice", ruleKey: "clientFinishApproval", category: "selection", details: "Oak finish", checklist: [], availableActions: ["approve"] }] });
    expect(await screen.findByText("Oak finish")).toBeVisible(); expect(screen.getAllByRole("heading", { name: row.lineName })).toHaveLength(1); expect(screen.getByRole("button", { name: "Approve" })).toBeVisible(); expect(screen.queryByText("Verify selected finish")).not.toBeInTheDocument(); expect(screen.getByRole("heading", { name: "Selections requiring your approval" })).toBeVisible();
  });
  it("does not invent a deadline before payment or unauthorized action", async () => {
    setup({ ...detail, entries: [{ ...row, category: "stock", ruleKey: "stockCheck", checklist: [], availableActions: [] }] }); expect(await screen.findByText("Deadline starts when initial payment is confirmed.")).toBeVisible(); expect(screen.queryByRole("button", { name: "Mark complete" })).not.toBeInTheDocument();
  });
});
