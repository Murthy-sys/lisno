import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { renderWithQuery } from "../../test/render";
import { server } from "../../test/server";
import { EstimateRevisionApprovals } from "./EstimateRevisionApprovals";
import type { ExistingItemRevisionTask } from "./leadsApi";

const auth = vi.hoisted(() => ({
  status: "authenticated", user: { id: "reviewer", role: "super_admin" },
  authorization: { permissions: ["estimation.estimate.read", "estimation.estimate.save"] }
}));
vi.mock("../../auth/AuthProvider", () => ({ useAuth: () => auth }));

const task: ExistingItemRevisionTask = {
  id: "revision-one", projectId: "project-one", estimateId: "estimate-one", lineId: "line-one", leadId: "lead-one",
  projectName: "Sample project", itemName: "Wall finish", status: "pending", reason: "Correct the approved quantity",
  originalLinePaise: 20000, proposedLinePaise: 40000, originalSubtotalPaise: 4000000, proposedSubtotalPaise: 4020000,
  originalTotalPaise: 4720000, proposedTotalPaise: 4743600,
  approverRole: "super_admin", expectedVersion: 2, changes: [{ label: "Quantity", approved: "2", proposed: "4" }]
};

describe("Estimate revision approvals", () => {
  it("shows the reviewed values, requires an approval note, and refreshes the task after approval", async () => {
    const decide = vi.fn();
    let pending = true;
    server.use(
      http.get("/api/v1/estimate-revision-approvals", () => HttpResponse.json({ data: pending ? [task] : [] })),
      http.post("/api/v1/estimate-revision-approvals/revision-one/decision", async ({ request }) => {
        decide(await request.json());
        pending = false;
        return HttpResponse.json({ data: { ...task, status: "awaiting_client" } });
      })
    );
    renderWithQuery(<MemoryRouter><EstimateRevisionApprovals /></MemoryRouter>);
    const user = userEvent.setup();
    await user.click(await screen.findByText("Sample project · Wall finish"));
    expect(screen.getByText("Correct the approved quantity", { exact: false })).toBeVisible();
    expect(screen.getByText("0.50%")).toBeVisible();
    expect(screen.getByText("Proposed: 4")).toBeVisible();
    expect(screen.getByText("₹47,436.00")).toBeVisible();
    expect(screen.getByRole("button", { name: "Approve revision" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Return for changes" })).toBeDisabled();
    await user.type(screen.getByRole("textbox", { name: "Reviewer note" }), "Verified the measurement");
    await user.click(screen.getByRole("button", { name: "Approve revision" }));
    await waitFor(() => expect(decide).toHaveBeenCalledExactlyOnceWith({
      expectedVersion: 2, decision: "approve", note: "Verified the measurement"
    }));
    expect(await screen.findByText("No estimate revision approvals are assigned to you.")).toBeVisible();
    expect(screen.getByText("Awaiting Client approval")).toBeVisible();
  });

  it("opens the linked addition and only gives the designated role decision controls", async () => {
    server.use(http.get("/api/v1/estimate-revision-approvals", () => HttpResponse.json({
      data: [{ ...task, changeKind: "add", approverRole: "estimator_sales" }]
    })));
    renderWithQuery(<MemoryRouter initialEntries={["/admin/dashboard?estimateRevision=revision-one"]}>
      <EstimateRevisionApprovals />
    </MemoryRouter>);
    expect(await screen.findByText("Sample project · Wall finish · New item")).toHaveFocus();
    expect(screen.getByText("Reviewer: Sales")).toBeVisible();
    expect(screen.queryByText("Approved item amount")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Approve revision" })).not.toBeInTheDocument();
  });
});
