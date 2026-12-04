import { MemoryRouter } from "react-router-dom";
import { render, screen } from "@testing-library/react";
import axe from "axe-core";
import { describe, expect, it } from "vitest";

import { SpacePlanningCompletion } from "./SpacePlanningCompletion";
import type { DesignStageOperational, DesignWorkflowStage } from "./projectWorkflowApi";

type PlanningSource = NonNullable<DesignStageOperational["spacePlanning"]>;
function fixture(reviewStatus: PlanningSource["reviewStatus"], completedAt: string | null = null): DesignWorkflowStage {
  return {
    id: "project-a:space-planning", type: "space_planning_tentative_look_feel", name: "Designer Uploading Space planning with Tentative look and Feel", order: 5,
    dependencyStageIds: [], status: "in_review", progress: 0, deadlineAt: null, deadlineTaskId: null, tasks: [],
    operational: {
      status: "in_review", version: 7,
      availableActions: [{ id: "space_planning_complete", label: "Complete space planning", actor: "designer", requiresProof: false }],
      timing: { state: "not_applicable", startsAt: null, targetAt: null, originalTargetAt: null, endsAt: null, remainingMs: null, band: null, clockOwner: null, designerElapsedMs: 0, clientElapsedMs: 0 },
      blockingReasons: [], facts: [], history: [],
      spacePlanning: { estimateId: "estimate-a", designPlanVersion: 3, reviewRoundId: "round-a", totalImages: 3, approvedImages: 0, readyForCompletion: false, completedAt, reviewStatus }
    }
  };
}

describe("Space planning status", () => {
  it("shows the pending Client render review and server-recorded completion before any images are approved", async () => {
    const stage = fixture("awaiting_client_render_approval", "2026-12-03T11:00:00Z");
    const { container } = render(<MemoryRouter><SpacePlanningCompletion stage={stage} reviewHref="#design-review" /></MemoryRouter>);
    expect(screen.getByRole("status")).toHaveTextContent("Awaiting Client render review");
    expect(screen.getByText("Space planning completed")).toBeVisible();
    expect(screen.getByRole("link", { name: "Review renders" })).toHaveAttribute("href", "/#design-review");
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    expect((await axe.run(container, { rules: { "color-contrast": { enabled: false } } })).violations).toEqual([]);
  });

  it.each([
    ["draft", "Prepare layouts for Client review"],
    ["changes_requested", "Design changes requested"],
    ["approved", "Render review complete"]
  ] as const)("shows %s without inviting another Client review or manual completion", (status, label) => {
    const stage = fixture(status);
    render(<MemoryRouter><SpacePlanningCompletion stage={stage} reviewHref="#design-review" /></MemoryRouter>);
    expect(screen.getByRole("status")).toHaveTextContent(label);
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("retains the historical completion from an older response", () => {
    const stage = fixture(undefined, "2026-12-03T11:00:00Z");
    render(<SpacePlanningCompletion stage={stage} />);
    expect(screen.getByRole("status")).toHaveTextContent("Space planning completed");
  });
});
