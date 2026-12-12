import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { PMExecutionTimingRecovery } from "./PMExecutionTimingRecovery";
import { unrecordedWorkflow } from "./pmWorkflowFixtures";
vi.mock("../procurement/ProcurementMainLineContext", () => ({ useMainLineDraft: vi.fn() }));

describe("project-level execution timing recovery", () => {
  it("requires confirmation and preserves a reason after evidence recovery fails", async () => {
    const submit = vi.fn().mockRejectedValue(new Error("Original approval history is unavailable."));
    const user = userEvent.setup();
    render(<PMExecutionTimingRecovery view={unrecordedWorkflow("p-one")} submit={submit} disabled={false} />);
    const button = screen.getByRole("button", { name: "Recover execution timeline" });
    expect(button).toBeDisabled();
    await user.type(screen.getByRole("textbox", { name: "Reason for recovery" }), "Recover the approved baseline");
    expect(button).toBeDisabled(); await user.click(screen.getByRole("checkbox")); await user.click(button);
    expect(submit).toHaveBeenCalledWith({ action: "recover_execution_timing", reason: "Recover the approved baseline" });
    expect(await screen.findByRole("alert")).toHaveTextContent("Original approval history is unavailable.");
    expect(screen.getByRole("textbox")).toHaveValue("Recover the approved baseline");
  });
  it("requires explicit draft reconciliation when source/version changes", async () => {
    const submit = vi.fn(); const user = userEvent.setup(); const view = unrecordedWorkflow("p-one");
    const rendered = render(<PMExecutionTimingRecovery view={view} submit={submit} disabled={false} />);
    await user.type(screen.getByRole("textbox"), "Reviewed records"); await user.click(screen.getByRole("checkbox"));
    rendered.rerender(<PMExecutionTimingRecovery view={{ ...view, version: 2, sourceToken: "b".repeat(64) }} submit={submit} disabled={false} />);
    expect(screen.getByRole("button", { name: "Recover execution timeline" })).toBeDisabled();
    expect(screen.getByRole("textbox")).toHaveValue("Reviewed records");
    await user.click(screen.getByRole("button", { name: "Discard draft and review current timing" }));
    expect(screen.getByRole("textbox")).toHaveValue(""); expect(screen.getByRole("checkbox")).not.toBeChecked();
    expect(submit).not.toHaveBeenCalled();
  });
  it("disables submission while refresh or mutation is pending", async () => {
    const user = userEvent.setup(); const submit = vi.fn();
    render(<PMExecutionTimingRecovery view={unrecordedWorkflow("p-one")} submit={submit} disabled />);
    await user.type(screen.getByRole("textbox"), "Recover original"); await user.click(screen.getByRole("checkbox"));
    expect(screen.getByRole("button", { name: "Recover execution timeline" })).toBeDisabled(); expect(submit).not.toHaveBeenCalled();
  });
});
