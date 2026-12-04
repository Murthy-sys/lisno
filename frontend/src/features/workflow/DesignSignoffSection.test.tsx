import { useState } from "react";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../../api/client";
import { renderWithQuery } from "../../test/render";
import { designSignoffFixture } from "../../test/fixtures/designSignoff";
import { DesignSignoffNotice, DesignSignoffSection, designSignoffAllowed } from "./DesignSignoffSection";
import { signOffDesign } from "./projectWorkflowApi";

vi.mock("./projectWorkflowApi", () => ({ signOffDesign: vi.fn() }));
vi.mock("../leads/estimateCollaborationQueries", () => ({ refreshEstimateCollaboration: vi.fn().mockResolvedValue(undefined) }));
vi.mock("../procurement/procurementLifecycleQueries", () => ({ refreshProcurementLifecycle: vi.fn().mockResolvedValue(undefined) }));

const pending = () => designSignoffFixture("project-1", { state: "awaiting_designer_signoff", signoff: null, canSignOff: true, procurementAllowed: false });
const confirmation = "I confirm that the Client-approved design is ready for Procurement.";
beforeEach(() => { vi.mocked(signOffDesign).mockReset(); });

describe("Designer signoff", () => {
  it("requires confirmation and submits the exact approved source with notes", async () => {
    vi.mocked(signOffDesign).mockResolvedValue(designSignoffFixture());
    renderWithQuery(<DesignSignoffSection projectId="project-1" actorId="designer-1" view={pending()} />);
    expect(screen.getByRole("button", { name: "Sign off design" })).toBeDisabled();
    fireEvent.change(screen.getByRole("textbox", { name: "Signoff note (optional)" }), { target: { value: "  Checked final drawings  " } });
    fireEvent.click(screen.getByRole("checkbox", { name: confirmation }));
    fireEvent.click(screen.getByRole("button", { name: "Sign off design" }));
    await screen.findByText("Designer signoff recorded.");
    expect(signOffDesign).toHaveBeenCalledOnce();
    expect(signOffDesign).toHaveBeenCalledWith("project-1", expect.objectContaining({
      expectedReviewRoundId: "design-round-1", expectedDesignPlanVersion: 1,
      expectedDesignLifecycleVersion: 2, expectedSourceDigest: "a".repeat(64), expectedAssignmentDigest: "b".repeat(64),
      confirmation: true, note: "Checked final drawings", idempotencyKey: expect.any(String)
    }));
    expect(screen.getByRole("heading", { name: "Design signed off" })).toBeInTheDocument();
  });

  it("does not expose a signing action to a read-only or unassigned actor", () => {
    renderWithQuery(<DesignSignoffSection projectId="project-1" actorId="admin-1" view={{ ...pending(), canSignOff: false }} />);
    expect(screen.queryByRole("button", { name: "Sign off design" })).not.toBeInTheDocument();
    expect(screen.getByText("Responsible designer: Assigned Designer")).toBeInTheDocument();
  });

  it("shows the Client signoff prerequisite before the Designer can sign", () => {
    renderWithQuery(<DesignSignoffSection projectId="project-1" actorId="designer-1" view={{
      ...pending(), state: "awaiting_client_signoff", canSignOff: false,
      blockers: [{ code: "CLIENT_DESIGN_SIGNOFF_REQUIRED", message: "The Client must sign off on the approved design." }]
    }} />);
    expect(screen.getByText("Awaiting Client signoff")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Sign off design" })).not.toBeInTheDocument();
  });

  it("displays final Client approval only when current Client signoff is recorded", () => {
    const unconfirmed = designSignoffFixture("project-1", {
      state: "awaiting_client_signoff", canSignOff: false, clientSignoff: null, signoff: null
    });
    const { unmount } = renderWithQuery(<DesignSignoffSection projectId="project-1" actorId="designer-1" view={unconfirmed} />);
    expect(unconfirmed.clientApproval).toBeTruthy();
    expect(screen.queryByText(/Client design approval recorded/)).not.toBeInTheDocument();
    const clientSignoff = {
      id: "client-signoff", reviewRoundId: "design-round-1", designPlanVersion: 1,
      designScopeRevision: null, sourceDigest: "a".repeat(64), signerId: "client-1", signedAt: "2026-12-01T08:00:00.000Z"
    };
    unmount();
    renderWithQuery(<DesignSignoffSection projectId="project-1" actorId="designer-1" view={{ ...pending(), clientSignoff }} />);
    expect(screen.getByText(/Client design approval recorded/)).toBeVisible();
  });

  it("fails closed for missing or cross-project readiness", () => {
    expect(designSignoffAllowed(undefined, "project-1")).toBe(false);
    expect(designSignoffAllowed(designSignoffFixture("project-2"), "project-1")).toBe(false);
    renderWithQuery(<DesignSignoffNotice projectId="project-1" view={designSignoffFixture("project-2")} />);
    expect(screen.getByText("Designer signoff status unavailable")).toBeInTheDocument();
    expect(screen.queryByText(/Responsible designer/)).not.toBeInTheDocument();
  });

  it("retries an uncertain result with the identical key and frozen payload", async () => {
    vi.mocked(signOffDesign).mockRejectedValueOnce(new TypeError("network")).mockResolvedValueOnce(designSignoffFixture());
    renderWithQuery(<DesignSignoffSection projectId="project-1" actorId="designer-1" view={pending()} />);
    fireEvent.click(screen.getByRole("checkbox", { name: confirmation }));
    fireEvent.click(screen.getByRole("button", { name: "Sign off design" }));
    fireEvent.click(await screen.findByRole("button", { name: "Retry saved signoff" }));
    await screen.findByText("Designer signoff recorded.");
    expect(vi.mocked(signOffDesign).mock.calls[1]).toEqual(vi.mocked(signOffDesign).mock.calls[0]);
  });

  it("retains notes and blocks a stale-source retry until refreshed", async () => {
    vi.mocked(signOffDesign).mockRejectedValue(new ApiError(409, "DESIGN_SIGNOFF_SOURCE_CHANGED", "The approved design changed."));
    renderWithQuery(<DesignSignoffSection projectId="project-1" actorId="designer-1" view={pending()} />);
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "Reviewed dimensions" } });
    fireEvent.click(screen.getByRole("checkbox", { name: confirmation }));
    fireEvent.click(screen.getByRole("button", { name: "Sign off design" }));
    await screen.findByText("The approved design changed.");
    expect(screen.getByRole("textbox")).toHaveValue("Reviewed dimensions");
    expect(screen.getByRole("button", { name: "Sign off design" })).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Retry saved signoff" })).not.toBeInTheDocument();
  });

  it("records success even when refreshing consumers fails", async () => {
    vi.mocked(signOffDesign).mockResolvedValue(designSignoffFixture());
    const refresh = vi.fn().mockRejectedValue(new Error("refresh failed"));
    renderWithQuery(<DesignSignoffSection projectId="project-1" actorId="designer-1" view={pending()} onRefresh={refresh} />);
    fireEvent.click(screen.getByRole("checkbox", { name: confirmation }));
    fireEvent.click(screen.getByRole("button", { name: "Sign off design" }));
    await screen.findByText("Designer signoff recorded. The latest project state could not be loaded.");
    expect(screen.queryByRole("button", { name: "Sign off design" })).not.toBeInTheDocument();
    expect(signOffDesign).toHaveBeenCalledOnce();
  });

  it("prevents repeated submission and clears confirmation when the source changes", async () => {
    let finish!: (value: ReturnType<typeof designSignoffFixture>) => void;
    vi.mocked(signOffDesign).mockReturnValue(new Promise(resolve => { finish = resolve; }));
    function ChangingSource() { const [value, setValue] = useState(pending()); return <><button onClick={() => setValue({ ...value, source: { ...value.source!, reviewRoundId: "next-round", designPlanVersion: 2 } })}>Change approved source</button><DesignSignoffSection projectId="project-1" actorId="designer-1" view={value} /></>; }
    renderWithQuery(<ChangingSource />);
    fireEvent.click(screen.getByRole("checkbox", { name: confirmation }));
    const button = screen.getByRole("button", { name: "Sign off design" }); fireEvent.click(button); fireEvent.click(button);
    expect(signOffDesign).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole("button", { name: "Change approved source" }));
    expect(screen.getByRole("checkbox", { name: confirmation })).not.toBeChecked();
    finish(designSignoffFixture());
    await waitFor(() => expect(screen.queryByText("Designer signoff recorded.")).not.toBeInTheDocument());
  });

  it("keeps previous signer history visible when a new signature is required", () => {
    renderWithQuery(<DesignSignoffSection projectId="project-1" actorId="designer-1" view={designSignoffFixture("project-1", { state: "stale", procurementAllowed: false, canSignOff: true })} />);
    expect(screen.getByRole("heading", { name: "Previous designer signoff" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Sign off design" })).toBeDisabled();
  });
});
