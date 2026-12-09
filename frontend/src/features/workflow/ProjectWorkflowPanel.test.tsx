import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Role, AuthorizationSnapshot } from "../../api/authorization-contract";
import type { DesignPlanReviewTask } from "../../api/types";
import { apiClient, ApiError } from "../../api/client";
import { authorizationFor } from "../../test/authFixtures";
import { server } from "../../test/server";
import { ProjectWorkflowPanel } from "./ProjectWorkflowPanel";
import { designWorkflowQueryKey } from "./useDesignWorkflowQuery";
import { projectWorkflowKeys, type DesignWorkflowView } from "./projectWorkflowApi";
import * as workflowApi from "./projectWorkflowApi";
import { EXECUTION_CHOICE_OPTIONS } from "../../../../shared/projects/executionChoice";

const authState = vi.hoisted(() => ({ user: { id: "viewer-one", role: "client" as Role }, authorization: null as AuthorizationSnapshot | null }));
vi.mock("../../auth/AuthProvider", () => ({ useAuth: () => authState }));
beforeEach(() => { server.use(http.get("/api/v1/projects/:projectId/material-selections", ({ params }) => HttpResponse.json({ data: { projectId: params.projectId, kickoffAvailable: false, readOnly: false, pendingCount: 0, canPrepare: false, issues: [], items: [] } })), http.get("/api/v1/projects/project-ui/design-requirements", () => HttpResponse.json({ data: { version: 0, sourceToken: "empty", entries: [], blockers: [], canReadInternal: false } }))); authState.user = { id: "viewer-one", role: "client" }; authState.authorization = authorizationFor("client", ["projects.design_workflow.read"]); });
vi.mock("../finance/DesignPaymentConfirmations", () => ({ ProjectInitialPaymentStatus: () => <section aria-label="Initial payment status">Initial payment kept</section> }));

const workflow: DesignWorkflowView = {
  projectId: "project-ui", projectName: "Project UI", serverNow: "2026-09-11T09:00:00.000Z", floors: [],
  estimateApprovalStatus: "approved",
  notices: [{ id: "key-ready", stageId: "keys", message: "Keys can now be handed over." }],
  projectStages: [{ id: "keys", name: "Key Collection", type: "key_collection", order: 2, status: "in_progress", progress: null, deadlineAt: null, deadlineTaskId: null, tasks: [], dependencyStageIds: [],
    operational: { status: "in_progress", version: 2, availableActions: [{ id: "keys_handed_over", label: "Confirm keys handed over", actor: "client", requiresProof: false }],
      timing: { state: "not_applicable", startsAt: null, targetAt: null, originalTargetAt: null, endsAt: null, remainingMs: null, band: null, clockOwner: null, designerElapsedMs: 0, clientElapsedMs: 0 },
      blockingReasons: [], facts: [], history: [] }
  }]
};

function setup(presentation: "full" | "client" | "designer" = "full", timelineContainer?: HTMLElement | null) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  render(<QueryClientProvider client={client}><ProjectWorkflowPanel projectId="project-ui" presentation={presentation} timelineContainer={timelineContainer} /></QueryClientProvider>);
  return client;
}

describe("ProjectWorkflowPanel", () => {
  it("shows linked Designer selection work once in Material selections while hiding its generic requirement", async () => {
    authState.user = { id: "viewer-one", role: "designer" };
    authState.authorization = authorizationFor("designer", ["projects.design_workflow.read"]);
    const materials = [{ id: "material-a", description: "Oak finish", brandName: "Brand A", materialTypeName: "Laminate", packSize: "Sheet" }, { id: "material-b", description: "Walnut finish", brandName: "Brand B", materialTypeName: "Laminate", packSize: "Sheet" }];
    server.use(
      http.get("/api/v1/projects/project-ui/design-workflow", () => HttpResponse.json({ data: workflow })),
      http.get("/api/v1/projects/project-ui/design-requirements", () => HttpResponse.json({ data: { version: 1, sourceToken: "current", canReadInternal: true, blockers: ["Kitchen joinery: Physical sample approval is pending."], entries: [{ id: "requirement-a", lineItemId: "line-a", mainLineId: "main-a", lineName: "Kitchen joinery", ruleKey: "physicalSampleApproval", label: "Physical sample approval", category: "selection", status: "pending", note: null, details: null, checklist: [], checkedPointIds: [], completedAt: null, completedById: null, deferredReason: null, dueAt: null, availableActions: ["defer"], materialSelectionId: "material-selection-a" }] } })),
      http.get("/api/v1/projects/project-ui/material-selections", () => HttpResponse.json({ data: { projectId: "project-ui", kickoffAvailable: true, readOnly: false, pendingCount: 1, canPrepare: true, issues: [], items: [{ projectId: "project-ui", origin: "automatic", requiresPhysicalApproval: true, id: "material-selection-a", lineItemId: "line-a", mainLineId: "main-a", lineName: "Kitchen joinery", roomId: "room-a", roomName: "Kitchen", version: 0, sourceToken: "current", status: "needs_options", issues: [], availableMaterials: materials, configuredMaterials: [], preparationMode: "image_only" as const, preparationSourceToken: "prep-source", rounds: [], currentRoundId: null, availableActions: ["initialize_images"] }] } }))
    );
    const client = setup("designer");
    expect(await screen.findByRole("heading", { name: "Material selections" })).toBeVisible();
    await userEvent.click(screen.getByRole("button", { name: "Material selections", expanded: false }));
    await waitFor(() => expect(client.getQueryState(["project-design-requirements", "project-ui", "viewer-one:designer"])?.status).toBe("success"));
    expect(screen.queryByRole("heading", { name: "Design requirements" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Defer to during-project selection" })).not.toBeInTheDocument();
    expect(screen.getAllByText("Kitchen joinery", { exact: true })).toHaveLength(1);
    await userEvent.setup().click(screen.getByText("Kitchen joinery", { exact: true }));
    expect(screen.getByLabelText("Upload image for option 1")).toBeVisible();
    expect(screen.getByLabelText("Upload image for option 2")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Save draft" })).not.toBeInTheDocument();
  });
  it("shows material selections independently of unpublished design requirements and keeps them after kickoff", async () => {
    const readMaterials = vi.fn(() => HttpResponse.json({ data: { projectId: "project-ui", kickoffAvailable: true, readOnly: false, pendingCount: 1, canPrepare: false, issues: [], items: [{ projectId: "project-ui", origin: "automatic", requiresPhysicalApproval: true, id: "material-selection-a", lineItemId: "line-a", mainLineId: "main-a", lineName: "Kitchen joinery", roomId: "room-a", roomName: "Kitchen", version: 0, sourceToken: "current", status: "needs_options", issues: [], availableMaterials: [], configuredMaterials: [], preparationMode: "image_only", preparationSourceToken: "prep-source", rounds: [], currentRoundId: null, availableActions: [] }] } }));
    server.use(http.get("/api/v1/projects/project-ui/design-workflow", () => HttpResponse.json({ data: workflow })), http.get("/api/v1/projects/project-ui/material-selections", readMaterials));
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(<QueryClientProvider client={client}><ProjectWorkflowPanel projectId="project-ui" presentation="client" showDesignRequirements={false} /></QueryClientProvider>);
    expect(await screen.findByRole("heading", { name: /Material selections awaiting your approval/ })).toBeVisible();
    const disclosure = screen.getByRole("button", { name: /Material selections awaiting your approval/, expanded: false });
    expect(await screen.findByText("1 pending")).toBeVisible();
    const user = userEvent.setup();
    disclosure.focus();
    await user.keyboard("{Enter}");
    expect(disclosure).toHaveAttribute("aria-expanded", "true");
    expect(disclosure).toHaveFocus();
    expect(await screen.findByText("Kitchen joinery")).toBeVisible(); expect(readMaterials).toHaveBeenCalledOnce();
    expect(screen.queryByRole("heading", { name: "Selections requiring your approval" })).not.toBeInTheDocument();
  });
  it("keeps material photo approval available when the Client has no separate requirements", async () => {
    const options = ["option-1", "option-2"].map(id => ({
      id, materialItemId: null, material: null, note: "", image: { id, filename: id + ".png", mimeType: "image/png", byteSize: 1 }
    }));
    const round = { id: "published-a", number: 1, status: "published", optionMode: "image_only", options, selectedOptionId: null };
    const selection = { id: "selection-a", projectId: "project-ui", lineName: "Kitchen joinery", roomName: "Kitchen", status: "awaiting_client",
      version: 1, sourceToken: "current", issues: [], configuredMaterials: [], availableMaterials: [], rounds: [round],
      currentRoundId: round.id, availableActions: ["approve"] };
    server.use(
      http.get("/api/v1/projects/project-ui/design-workflow", () => HttpResponse.json({ data: workflow })),
      http.get("/api/v1/projects/project-ui/material-selections", () => HttpResponse.json({ data: {
        projectId: "project-ui", kickoffAvailable: true, readOnly: false, pendingCount: 1, canPrepare: false, issues: [], items: [selection]
      } }))
    );
    vi.spyOn(apiClient, "getBlob").mockResolvedValue({ blob: new Blob(["photo"]), filename: "material.png" });
    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:photo");
    const client = setup("client");
    await userEvent.click(await screen.findByRole("button", { name: /Material selections awaiting your approval/, expanded: false }));
    const table = await screen.findByRole("table", { name: "Materials for Kitchen joinery" });
    await waitFor(() => expect(within(table).getAllByRole("img")).toHaveLength(2));
    within(table).getAllByRole("img").forEach(photo => fireEvent.load(photo));
    await userEvent.setup().click(within(table).getByRole("radio", { name: "Select option 2" }));
    expect(within(table).getByRole("button", { name: "Approve selected material" })).toBeEnabled();
    await waitFor(() => expect(client.getQueryState(["project-design-requirements", "project-ui", "viewer-one:client"])?.status).toBe("success"));
    expect(document.getElementById("design-requirements")).toBeNull();
  });
  it("keeps a newer authorized workflow when a cancelled older read later returns not found", async () => {
    let rejectOld!: (error: Error) => void;
    const oldRead = new Promise<Awaited<ReturnType<typeof workflowApi.getDesignWorkflow>>>((_resolve, reject) => { rejectOld = reject; });
    const fresh = { ...workflow, receivedAt: Date.now(), projectName: "Current authorized project" };
    const read = vi.spyOn(workflowApi, "getDesignWorkflow").mockReturnValueOnce(oldRead).mockResolvedValue(fresh);
    const client = setup();
    const queryKey = designWorkflowQueryKey("project-ui", "viewer-one", "client");
    await waitFor(() => expect(read).toHaveBeenCalledOnce());
    await act(async () => {
      await client.cancelQueries({ queryKey, exact: true });
      await client.refetchQueries({ queryKey, exact: true });
    });
    expect(await screen.findByRole("button", { name: "Confirm keys handed over" })).toBeVisible();
    expect(client.getQueryData(queryKey)).toEqual(fresh);
    await act(async () => {
      rejectOld(new ApiError(404, "NOT_FOUND", "Earlier access was unavailable"));
      await oldRead.catch(() => undefined);
    });
    expect(client.getQueryData(queryKey)).toEqual(fresh);
    expect(screen.getByRole("button", { name: "Confirm keys handed over" })).toBeVisible();
    expect(screen.getByText("Keys can now be handed over.")).toBeVisible();
    expect(read).toHaveBeenCalledTimes(2);
  });

  it.each([401, 403, 404])("clears private workflow after a save returns %s even when revalidation fails, then recovers after an authorized read", async status => {
    authState.authorization = authorizationFor("client", ["projects.design_workflow.read", "projects.design_workflow.act", "design.plan_response_tasks.read"]);
    let denied = false;
    let revalidated = false;
    const current: DesignWorkflowView = { ...workflow, executionChoice: {
      status: "available", version: 7, canSelect: true, keyCollectionStageId: "keys", blockingReason: null, options: EXECUTION_CHOICE_OPTIONS, selection: null
    } };
    const cachedReview: DesignPlanReviewTask = {
      id: "review-private", estimateId: "estimate-private", projectId: "project-ui", projectName: "Private review project", clientName: "Private review client",
      designPlanVersion: 15, status: "approved", deliveryStatus: "sent", submittedAt: "2026-11-27T09:00:00Z", version: 2, attachmentNames: [], canDecide: false, decision: null
    };
    const read = vi.fn(() => denied && !revalidated
      ? HttpResponse.json({ error: { code: "UNAVAILABLE", message: "Refresh unavailable" } }, { status: 503 })
      : HttpResponse.json({ data: revalidated ? { ...current, executionChoice: { ...current.executionChoice!, canSelect: false } } : current }));
    server.use(
      http.get("/api/v1/projects/project-ui/design-workflow", read),
      http.get("/api/v1/admin/design-plan-response-tasks", () => HttpResponse.json({ data: [cachedReview] })),
      http.post("/api/v1/projects/project-ui/design-workflow/actions", () => { denied = true; return HttpResponse.json({ error: { code: "DENIED", message: "Unavailable" } }, { status }); })
    );
    const client = setup("client");
    const otherActorKey = designWorkflowQueryKey("project-ui", "viewer-other", "client");
    client.setQueryData(otherActorKey, current);
    const user = userEvent.setup();
    await user.click(await screen.findByRole("radio", { name: "Option 1" }));
    expect(await screen.findByRole("region", { name: "Design reviews" })).toBeVisible();
    expect(screen.getByText("Private review client")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Save execution choice" }));
    await user.click(screen.getByRole("button", { name: "Save permanently" }));
    await waitFor(() => expect(read).toHaveBeenCalledTimes(2));
    expect(await screen.findByRole("alert")).toHaveTextContent("Project stages could not be refreshed");
    expect(client.getQueryData(designWorkflowQueryKey("project-ui", "viewer-one", "client"))).toBeNull();
    expect(client.getQueryData(otherActorKey)).toEqual(current);
    expect(screen.queryByRole("region", { name: "Execution choice" })).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Project progress" })).not.toBeInTheDocument();
    expect(screen.queryByText("Keys can now be handed over.")).not.toBeInTheDocument();
    expect(client.getQueryData(projectWorkflowKeys.projectReviews("project-ui"))).toEqual([cachedReview]);
    expect(screen.queryByRole("region", { name: "Design reviews" })).not.toBeInTheDocument();
    expect(screen.queryByText("Private review client")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Reload workflow" }));
    await waitFor(() => expect(read).toHaveBeenCalledTimes(3));
    expect(screen.queryByRole("region", { name: "Execution choice" })).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Design reviews" })).not.toBeInTheDocument();
    revalidated = true;
    await user.click(screen.getByRole("button", { name: "Reload workflow" }));
    expect(await screen.findByRole("region", { name: "Execution choice" })).toBeVisible();
    expect(screen.getByText("Awaiting the Client’s execution choice.")).toBeVisible();
    expect(await screen.findByRole("region", { name: "Design reviews" })).toBeVisible();
    expect(screen.getByText("Private review client")).toBeInTheDocument();
    expect(screen.queryByRole("radio")).not.toBeInTheDocument();
    expect(client.getQueryData<DesignWorkflowView>(designWorkflowQueryKey("project-ui", "viewer-one", "client"))?.executionChoice?.canSelect).toBe(false);
  });

  it("saves the dedicated execution choice and refreshes its canonical locked display", async () => {
    authState.authorization = authorizationFor("client", ["projects.design_workflow.read", "projects.design_workflow.act"]);
    const stage = workflow.projectStages![0]!;
    const kickoff = { ...stage, id: "kickoff", name: "Client Kick off", type: "client_kickoff" as const,
      operational: { ...stage.operational!, availableActions: [] } };
    let current: DesignWorkflowView = { ...workflow, projectStages: [kickoff], executionChoice: {
      status: "available", version: 7, canSelect: true, keyCollectionStageId: "keys", blockingReason: null, options: EXECUTION_CHOICE_OPTIONS, selection: null
    } };
    const save = vi.fn(async ({ request }: { request: Request }) => {
      const command = await request.json();
      expect(command).toMatchObject({ action: "execution_path_select", expectedVersion: 7, stageId: "keys", data: { optionId: "option_2", definitionVersion: 1, acknowledgedIrreversible: true } });
      expect(command.idempotencyKey).toEqual(expect.any(String));
      const option = EXECUTION_CHOICE_OPTIONS[1]!;
      current = { ...current, projectStages: [{ ...kickoff, operational: { ...kickoff.operational,
        availableActions: [{ id: "client_kickoff_complete", label: "Complete Client Kick off", actor: "client", requiresProof: false }] } }], executionChoice: { ...current.executionChoice!, status: "locked", version: 8, canSelect: false,
        selection: { optionId: option.id, optionLabel: option.label, definitionVersion: 1, phases: option.phases, selectedAt: "2026-11-27T09:00:00Z" } } };
      return HttpResponse.json({ data: { version: 8 } });
    });
    server.use(http.get("/api/v1/projects/project-ui/design-workflow", () => HttpResponse.json({ data: current })), http.post("/api/v1/projects/project-ui/design-workflow/actions", save));
    setup("client");
    const user = userEvent.setup();
    await user.click(await screen.findByRole("radio", { name: "Option 2" }));
    expect(screen.queryByRole("region", { name: "Client Kick off available actions" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Save execution choice" }));
    await user.click(screen.getByRole("button", { name: "Save permanently" }));
    const sequence = await screen.findByRole("list", { name: "Planned sequence" });
    expect(sequence).toHaveTextContent("3D layoutRendersSelections");
    expect(sequence).not.toHaveTextContent("Production");
    expect(await screen.findByRole("region", { name: "Client Kick off available actions" })).toBeVisible();
    expect(save).toHaveBeenCalledOnce();
    expect(screen.queryByRole("radio")).not.toBeInTheDocument();
  });

  it("keeps a saved choice visible through an estimate source issue and removes it when project access is revoked", async () => {
    const option = EXECUTION_CHOICE_OPTIONS[0]!;
    server.use(http.get("/api/v1/projects/project-ui/design-workflow", () => HttpResponse.json({ data: { ...workflow, estimateApprovalStatus: "source_issue", executionChoice: {
      status: "locked", version: 8, canSelect: false, keyCollectionStageId: "keys", blockingReason: null, options: EXECUTION_CHOICE_OPTIONS,
      selection: { optionId: option.id, optionLabel: option.label, definitionVersion: 1, phases: option.phases, selectedAt: "2026-11-27T09:00:00Z" }
    } } })));
    const client = setup("client");
    expect(await screen.findByRole("list", { name: "Planned sequence" })).toBeVisible();
    expect(screen.queryByRole("heading", { name: "Project progress" })).not.toBeInTheDocument();
    server.use(http.get("/api/v1/projects/project-ui/design-workflow", () => HttpResponse.json({ error: { code: "NOT_FOUND", message: "Unavailable" } }, { status: 404 })));
    await act(async () => { await client.invalidateQueries({ queryKey: projectWorkflowKeys.designWorkflow("project-ui") }); });
    await waitFor(() => expect(screen.queryByRole("region", { name: "Execution choice" })).not.toBeInTheDocument());
    server.use(http.get("/api/v1/projects/project-ui/design-workflow", () => HttpResponse.json({ error: { code: "UNAVAILABLE", message: "Unavailable" } }, { status: 503 })));
    await act(async () => { await client.invalidateQueries({ queryKey: projectWorkflowKeys.designWorkflow("project-ui") }); });
    expect(screen.queryByRole("list", { name: "Planned sequence" })).not.toBeInTheDocument();
  });

  it.each([
    { role: "client", presentation: "full", title: "Selections requiring your approval" },
    { role: "client", presentation: "client", title: "Selections requiring your approval" },
    { role: "designer", presentation: "designer", title: "Design requirements" }
  ] as const)("handles empty requirements for $role in $presentation presentation", async ({ role, presentation, title }) => {
    authState.user.role = role;
    server.use(
      http.get("/api/v1/projects/project-ui/design-workflow", () => HttpResponse.json({ data: workflow })),
      http.get("/api/v1/projects/project-ui/design-requirements", () => HttpResponse.json({ data: {
        version: 0, sourceToken: "empty", entries: [], blockers: [], canReadInternal: role !== "client"
      } }))
    );
    const client = setup(presentation);
    await waitFor(() => expect(client.getQueryState(["project-design-requirements", "project-ui", `viewer-one:${role}`])?.status).toBe("success"));
    if (role === "designer") {
      expect(await screen.findByText("No configured design requirements for the current estimate.")).toBeVisible();
      expect(screen.getByRole("heading", { name: title })).toBeVisible();
    } else {
      await waitFor(() => expect(document.getElementById("design-requirements")).toBeNull());
    }
  });

  it("omits hidden selections and their read while retaining workflow actions through visibility changes", async () => {
    const readRequirements = vi.fn(() => HttpResponse.json({ data: {
      version: 0, sourceToken: "empty", entries: [], blockers: [], canReadInternal: false
    } }));
    server.use(
      http.get("/api/v1/projects/project-ui/design-workflow", () => HttpResponse.json({ data: workflow })),
      http.get("/api/v1/projects/project-ui/design-requirements", readRequirements)
    );
    const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    const content = (showDesignRequirements: boolean) => <QueryClientProvider client={client}>
      <ProjectWorkflowPanel projectId="project-ui" showDesignRequirements={showDesignRequirements} />
    </QueryClientProvider>;
    const view = render(content(false));
    const user = userEvent.setup();
    expect(await screen.findByRole("button", { name: "Confirm keys handed over" })).toBeVisible();
    expect(screen.queryByRole("heading", { name: /Selections requiring your approval|Design requirements/ })).not.toBeInTheDocument();
    expect(screen.queryByText("No configured design requirements for the current estimate.")).not.toBeInTheDocument();
    expect(readRequirements).not.toHaveBeenCalled();
    await user.click(await screen.findByRole("button", { name: "Confirm keys handed over" }));
    await user.type(screen.getByRole("textbox", { name: "Note" }), "Keep this handover note");

    view.rerender(content(true));
    await waitFor(() => expect(client.getQueryState(["project-design-requirements", "project-ui", "viewer-one:client"])?.status).toBe("success"));
    await waitFor(() => expect(document.getElementById("design-requirements")).toBeNull());
    expect(readRequirements).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("textbox", { name: "Note" })).toHaveValue("Keep this handover note");

    view.rerender(content(false));
    expect(screen.queryByRole("heading", { name: "Selections requiring your approval" })).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Project progress" })).not.toBeInTheDocument();
    expect(screen.getByRole("form", { name: "Confirm keys handed over" })).toBeVisible();
    expect(screen.getByRole("textbox", { name: "Note" })).toHaveValue("Keep this handover note");
    expect(readRequirements).toHaveBeenCalledTimes(1);
  });

  it("shows pending and source-issue progress for the Designer without mounting actions", async () => {
    authState.user.role = "designer";
    let status: DesignWorkflowView["estimateApprovalStatus"] = "awaiting_approval";
    server.use(http.get("/api/v1/projects/project-ui/design-workflow", () => HttpResponse.json({ data: { ...workflow, estimateApprovalStatus: status } })));
    const client = setup("full");
    expect(await screen.findByRole("heading", { name: "Project progress" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Key Collection — In progress" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Confirm keys handed over" })).not.toBeInTheDocument();
    expect(screen.getByText("Estimate approval is pending. Project progress is available for review.")).toBeVisible();
    status = "source_issue";
    await act(async () => { await client.invalidateQueries({ queryKey: projectWorkflowKeys.designWorkflow("project-ui") }); });
    expect(await screen.findByText(/The estimate source needs attention/)).toBeVisible();
    expect(screen.getByRole("heading", { name: "Project progress" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Confirm keys handed over" })).not.toBeInTheDocument();
  });

  it.each(["procurement", "site_manager"] as const)("keeps %s as a read-only observer even for an approved estimate", async (role) => {
    authState.user.role = role;
    server.use(http.get("/api/v1/projects/project-ui/design-workflow", () => HttpResponse.json({ data: workflow })));
    setup();
    expect(await screen.findByRole("region", { name: "Project notifications" })).toBeVisible();
    expect(document.querySelector(".workflow-progress")).toBeNull();
    expect(screen.queryByRole("button", { name: "Key Collection — In progress" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Confirm keys handed over" })).not.toBeInTheDocument();
  });

  it.each([403, 404])("removes retained workflow and notices after access returns %s", async (status) => {
    authState.user.role = "designer";
    server.use(http.get("/api/v1/projects/project-ui/design-workflow", () => HttpResponse.json({ data: workflow })));
    const client = setup();
    expect(await screen.findByRole("heading", { name: "Project progress" })).toBeVisible();
    server.use(http.get("/api/v1/projects/project-ui/design-workflow", () => HttpResponse.json({ error: { code: "DENIED", message: "Unavailable" } }, { status })));
    await act(async () => { await client.invalidateQueries({ queryKey: projectWorkflowKeys.designWorkflow("project-ui") }); });
    await waitFor(() => expect(screen.queryByRole("heading", { name: "Project progress" })).not.toBeInTheDocument());
    expect(screen.queryByRole("region", { name: "Project notifications" })).not.toBeInTheDocument();
  });

  it("does not reuse another actor's progress while the next identity is denied", async () => {
    authState.user.role = "designer";
    server.use(http.get("/api/v1/projects/project-ui/design-workflow", () => HttpResponse.json({ data: workflow })));
    const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
    const content = () => <QueryClientProvider client={client}><ProjectWorkflowPanel projectId="project-ui" /></QueryClientProvider>;
    const view = render(content());
    expect(await screen.findByRole("heading", { name: "Project progress" })).toBeVisible();
    authState.user = { id: "viewer-two", role: "designer" };
    server.use(http.get("/api/v1/projects/project-ui/design-workflow", () => HttpResponse.json({ error: { code: "DENIED", message: "Unavailable" } }, { status: 404 })));
    view.rerender(content());
    expect(screen.queryByRole("heading", { name: "Project progress" })).not.toBeInTheDocument();
    expect(await screen.findByRole("alert")).toHaveTextContent("Project stages could not be refreshed");
  });

  it.each(["awaiting_approval", "source_issue", undefined, "unknown"] as const)("hides every stage for approval status %s while retaining other project content", async (status) => {
    server.use(http.get("/api/v1/projects/project-ui/design-workflow", () => HttpResponse.json({ data: {
      ...workflow,
      estimateApprovalStatus: status,
      initialPayment: { confirmedAt: null, canConfirm: false, version: 0, status: "awaiting_estimate_approval" }
    } })));
    setup();
    expect(await screen.findByRole("region", { name: "Project notifications" })).toBeVisible();
    expect(screen.getByRole("region", { name: "Initial payment status" })).toBeVisible();
    expect(screen.queryByRole("heading", { name: "Project progress" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Key Collection — In progress" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Confirm keys handed over" })).not.toBeInTheDocument();
  });

  it("does not show a different project's approved workflow", async () => {
    server.use(http.get("/api/v1/projects/project-ui/design-workflow", () => HttpResponse.json({ data: { ...workflow, projectId: "project-other" } })));
    setup();
    expect(await screen.findByRole("alert")).toHaveTextContent("Project stages could not be refreshed");
    expect(screen.queryByRole("region", { name: "Project notifications" })).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Project progress" })).not.toBeInTheDocument();
  });

  it.each(["full", "client", "designer"] as const)("keeps the tracker hidden from a Client using the %s presentation after approval", async presentation => {
    let approvalStatus: DesignWorkflowView["estimateApprovalStatus"] = "awaiting_approval";
    server.use(http.get("/api/v1/projects/project-ui/design-workflow", () => HttpResponse.json({ data: { ...workflow, estimateApprovalStatus: approvalStatus } })));
    const portal = document.createElement("div");
    document.body.append(portal);
    try {
      const client = setup(presentation, portal);
      await waitFor(() => expect(client.getQueryState(designWorkflowQueryKey("project-ui", "viewer-one", "client"))?.status).toBe("success"));
      expect(portal).toBeEmptyDOMElement();
      approvalStatus = "approved";
      await act(async () => { await client.invalidateQueries({ queryKey: projectWorkflowKeys.designWorkflow("project-ui") }); });
      expect(await screen.findByRole("button", { name: "Confirm keys handed over" })).toBeVisible();
      expect(portal).toBeEmptyDOMElement();
      expect(screen.queryByRole("button", { name: "Key Collection — In progress" })).not.toBeInTheDocument();
      expect(screen.queryByRole("timer")).not.toBeInTheDocument();
    } finally {
      portal.remove();
    }
  });

  it("keeps Client kickoff and handover actions reachable without navigating stages", async () => {
    const keys = workflow.projectStages![0]!;
    const kickoff = { ...keys, id: "kickoff", type: "client_kickoff", name: "Client Kick off", order: 1, operational: {
      ...keys.operational!, availableActions: [{ id: "client_kickoff_complete", label: "Complete Client Kick off", actor: "client", requiresProof: false }]
    } };
    server.use(http.get("/api/v1/projects/project-ui/design-workflow", () => HttpResponse.json({ data: {
      ...workflow, projectStages: [kickoff, keys]
    } })));
    setup("client");
    expect(await screen.findByRole("region", { name: "Client Kick off available actions" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Confirm keys handed over" })).toBeVisible();
    expect(document.querySelector(".workflow-progress__navigation")).toBeNull();
  });

  it.each([true, false])("keeps saved furniture dimensions readable with a paired kickoff stage: %s", async paired => {
    const base = workflow.projectStages![0]!;
    const furniture = { ...base, id: "furniture", type: "existing_furniture_dimensions", name: "Existing furniture", operational: {
      ...base.operational!, availableActions: [], rooms: [{ id: "bedroom", name: "Bedroom", required: true, hasDimensions: true, canProceed: true,
        dimensions: { submissionEventId: "measurement-a", revision: 1, status: "approved", submittedAt: workflow.serverNow,
          items: [{ id: "cabinet", name: "Wardrobe", length: 2, width: 1, unit: "m" }] } }]
    } };
    const kickoff = { ...base, id: "kickoff", type: "client_kickoff", name: "Client Kick off",
      operational: { ...base.operational!, status: "completed", availableActions: [] } };
    server.use(http.get("/api/v1/projects/project-ui/design-workflow", () => HttpResponse.json({ data: { ...workflow, projectStages: paired ? [kickoff, furniture] : [furniture] } })));
    setup("client");
    if (paired) {
      const section = await screen.findByRole("region", { name: kickoff.name });
      const toggle = within(section).getByText("Existing furniture").closest("summary")!;
      expect(toggle.parentElement).not.toHaveAttribute("open");
      await userEvent.click(toggle);
      expect(screen.queryByRole("heading", { name: furniture.name })).toBeNull();
    }
    const table = await screen.findByRole("table", { name: "Furniture measurements for Bedroom" });
    expect(within(table).getByRole("rowheader", { name: "Wardrobe" })).toBeVisible();
    expect(document.querySelector(".workflow-progress__navigation")).toBeNull();
  });

  it.each(["in_progress", "completed"])("saves a direct Client furniture response from a %s kickoff and refreshes in place", async status => {
    const base = workflow.projectStages![0]!;
    const kickoff = { ...base, id: "kickoff", type: "client_kickoff", name: "Client Kick off",
      operational: { ...base.operational!, version: 11, status, availableActions: [] } };
    let saved = false;
    let payload: unknown;
    const read = () => ({ ...base, id: "furniture", type: "existing_furniture_dimensions", name: "Collect dimensions",
      operational: { ...base.operational!, workflowVersion: 3, version: saved ? 12 : 11,
        clientFurnitureRequest: saved ? { roomIds: [], hasFurniture: false, needsAssistance: null, assistanceFeePaise: null,
          responseEventId: "client-response", respondedAt: workflow.serverNow } : undefined,
        availableActions: saved ? [] : [{ id: "furniture_choice", label: "Confirm furniture needs", actor: "client", requiresProof: false }] } });
    server.use(
      http.get("/api/v1/projects/project-ui/design-workflow", () => HttpResponse.json({ data: { ...workflow, projectStages: [{ ...kickoff, operational: { ...kickoff.operational, availableActions: status === "completed" ? [] : [{ id: "client_kickoff_complete", actor: "client", label: "Complete Client Kick off", requiresProof: false, disabledReason: saved ? undefined : "Confirm existing furniture before completing Client kickoff." }] } }, read()] } })),
      http.post("/api/v1/projects/project-ui/design-workflow/actions", async ({ request }) => {
        payload = await request.json(); saved = true;
        return HttpResponse.json({ data: { version: 12 } });
      })
    );
    setup("client");
    const section = await screen.findByRole("region", { name: kickoff.name });
    const toggle = within(section).getByText("Existing furniture").closest("summary")!;
    const user = userEvent.setup();
    if (status !== "completed") expect(within(section).getByRole("button", {name: "Complete Client Kick off"})).toHaveAccessibleDescription("Confirm existing furniture before completing Client kickoff.");
    await user.click(toggle);
    await user.click(within(within(section).getByRole("radiogroup", { name: /Do you have existing furniture/ })).getByRole("radio", { name: "No" }));
    await user.click(within(section).getByRole("button", { name: "Confirm furniture needs" }));
    expect(await within(section).findByText("The Client confirmed there is no existing furniture.")).toBeVisible();
    expect(within(section).queryByText("Confirm existing furniture before completing Client kickoff.")).toBeNull();
    expect(toggle.parentElement).toHaveAttribute("open");
    expect(payload).toMatchObject({ stageId: "furniture", action: "furniture_choice", expectedVersion: 11, data: { hasFurniture: false } });
  });

  it("shows the Designer only the pending Client furniture status until the Client reviews the revised estimate", async () => {
    authState.user.role = "designer";
    authState.authorization = authorizationFor("designer", ["projects.design_workflow.read"]);
    const base = workflow.projectStages![0]!;
    let pending = true;
    server.use(http.get("/api/v1/projects/project-ui/design-workflow", () => HttpResponse.json({ data: { ...workflow, projectStages: [
      { ...base, id: "kickoff", type: "client_kickoff", name: "Client Kick off",
        operational: { ...base.operational!, status: "completed", availableActions: [] } },
      { ...base, id: "furniture", type: "existing_furniture_dimensions", name: "Existing furniture",
        operational: { ...base.operational!, workflowVersion: 3, availableActions: [],
          ...(pending ? { furnitureReview: { status: "confirm_saved", approvedScopeRevision: 4, affectedRoomIds: [] } } : {}) } }
    ] } })));
    const query = setup("designer");
    expect(await screen.findByText("Awaiting Client furniture confirmation", { exact: true })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Confirm saved details" })).not.toBeInTheDocument();
    pending = false;
    await act(async () => { await query.invalidateQueries({ queryKey: projectWorkflowKeys.designWorkflow("project-ui") }); });
    await waitFor(() => expect(screen.queryByText("Awaiting Client furniture confirmation", { exact: true })).not.toBeInTheDocument());
  });

  it("mounts stage navigation and its countdown in the Designer’s external timeline", async () => {
    authState.user.role = "designer";
    authState.authorization = authorizationFor("designer", ["projects.design_workflow.read"]);
    const stage = workflow.projectStages![0]!;
    const deadline = "2026-09-12T09:00:00.000Z";
    server.use(http.get("/api/v1/projects/project-ui/design-workflow", () => HttpResponse.json({ data: {
      ...workflow, projectStages: [{ ...stage, deadlineAt: deadline, operational: { ...stage.operational!, timing: {
        ...stage.operational!.timing, state: "running", remainingMs: 86400000, targetAt: deadline, originalTargetAt: deadline
      } } }]
    } })));
    const portal = document.createElement("div");
    document.body.append(portal);
    try {
      setup("designer", portal);
      expect(await within(portal).findByRole("button", { name: "Key Collection — In progress" })).toBeVisible();
      expect(within(portal).getByRole("timer")).toBeVisible();
    } finally {
      portal.remove();
    }
  });

  it("refetches a workday timer at the server calendar transition", async () => {
    authState.user.role = "designer";
    authState.authorization = authorizationFor("designer", ["projects.design_workflow.read"]);
    const stage = workflow.projectStages![0]!;
    const targetAt = "2026-09-14T09:00:00.000Z";
    let reads = 0;
    server.use(http.get("/api/v1/projects/project-ui/design-workflow", () => {
      const first = ++reads === 1;
      return HttpResponse.json({ data: {
        ...workflow, serverNow: first ? "2026-09-11T23:59:59.000Z" : "2026-09-12T00:00:01.000Z", projectStages: [{
          ...stage, type: "site_measurement", name: "On Site Actual Measurement",
          operational: { ...stage.operational!, timing: { ...stage.operational!.timing,
            state: first ? "running" : "paused", remainingMs: first ? 3601_000 : 3600_000, targetAt,
            nextTransitionAt: first ? "2026-09-12T00:00:00.000Z" : "2026-09-14T00:00:00.000Z"
          } }
        }]
      } });
    }));
    setup("designer");
    expect(await screen.findByRole("timer", { name: "On Site Actual Measurement timer" })).toBeVisible();
    expect(await screen.findByText("Paused for weekend", undefined, { timeout: 3000 })).toBeVisible();
    expect(reads).toBe(2);
  });

  it("does not flash stages while loading or after an initial request fails", async () => {
    let finish!: (response: Response) => void;
    server.use(http.get("/api/v1/projects/project-ui/design-workflow", async () => new Promise<Response>((resolve) => { finish = resolve; })));
    setup();
    expect(screen.getByRole("status")).toHaveTextContent("Loading project stages");
    expect(screen.queryByRole("heading", { name: "Project progress" })).not.toBeInTheDocument();
    await waitFor(() => expect(finish).toBeTypeOf("function"));
    await act(async () => { finish(HttpResponse.json({ error: { code: "UNAVAILABLE", message: "No workflow" } }, { status: 503 })); });
    expect(await screen.findByRole("alert")).toHaveTextContent("Project stages could not be refreshed");
    expect(screen.queryByRole("heading", { name: "Project progress" })).not.toBeInTheDocument();
  });

  it("unmounts previously approved stages after a successful source-issue refresh", async () => {
    let approvalStatus: DesignWorkflowView["estimateApprovalStatus"] = "approved";
    server.use(http.get("/api/v1/projects/project-ui/design-workflow", () => HttpResponse.json({ data: { ...workflow, estimateApprovalStatus: approvalStatus } })));
    const client = setup();
    expect(await screen.findByRole("button", { name: "Confirm keys handed over" })).toBeVisible();
    approvalStatus = "source_issue";
    await act(async () => { await client.invalidateQueries({ queryKey: projectWorkflowKeys.designWorkflow("project-ui") }); });
    await waitFor(() => expect(screen.queryByRole("button", { name: "Confirm keys handed over" })).not.toBeInTheDocument());
  });

  it("keeps the Designer stage blocker without separate payment, notification or SLA reminder cards", async () => {
    authState.user.role = "designer";
    authState.authorization = authorizationFor("designer", ["projects.design_workflow.read"]);
    const designerWorkflow: DesignWorkflowView = {
      ...workflow,
      initialPayment: { confirmedAt: null, canConfirm: false, version: 2, status: "awaiting_payment" },
      projectStages: workflow.projectStages!.map((stage) => ({ ...stage, operational: {
        ...stage.operational!, availableActions: [], blockingReasons: ["Awaiting initial payment confirmation."],
        reminders: [{ id: "sla-reminder", label: "Internal manager SLA reminder", dueAt: "2026-09-12T09:00:00.000Z" }]
      } }))
    };
    server.use(http.get("/api/v1/projects/project-ui/design-workflow", () => HttpResponse.json({ data: designerWorkflow })));
    const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    render(<QueryClientProvider client={client}><ProjectWorkflowPanel projectId="project-ui" presentation="designer" /></QueryClientProvider>);
    expect(await screen.findByRole("button", { name: "Collapse Key Collection" })).toBeVisible();
    expect(screen.getByText("Awaiting initial payment confirmation.")).toBeVisible();
    expect(screen.queryByRole("region", { name: "Project notifications" })).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Stage SLA reminders" })).not.toBeInTheDocument();
    expect(screen.queryByText("Keys can now be handed over.")).not.toBeInTheDocument();
    expect(screen.queryByText("Internal manager SLA reminder")).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Initial payment" })).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Project progress" })).not.toBeInTheDocument();
  });

  it("keeps an open action and its unsaved note when a background refresh fails", async () => {
    server.use(http.get("/api/v1/projects/project-ui/design-workflow", () => HttpResponse.json({ data: workflow })));
    const user = userEvent.setup();
    const client = setup();
    await user.click(await screen.findByRole("button", { name: "Confirm keys handed over" }));
    await user.type(screen.getByRole("textbox", { name: "Note" }), "Keep this handover note");
    server.use(http.get("/api/v1/projects/project-ui/design-workflow", () => HttpResponse.json({ error: { code: "UNAVAILABLE", message: "Refresh unavailable" } }, { status: 503 })));
    await act(async () => { await client.invalidateQueries({ queryKey: projectWorkflowKeys.designWorkflow("project-ui") }); });
    expect(await screen.findByRole("alert")).toHaveTextContent("your open form has been kept");
    expect(screen.getByRole("textbox", { name: "Note" })).toHaveValue("Keep this handover note");
    expect(screen.getByRole("form", { name: "Confirm keys handed over" })).toBeVisible();
  });

  it("keeps Designer project notices visible when the current stage is collapsed", async () => {
    authState.user.role = "designer";
    authState.authorization = authorizationFor("designer", ["projects.design_workflow.read"]);
    server.use(http.get("/api/v1/projects/project-ui/design-workflow", () => HttpResponse.json({ data: workflow })));
    const user = userEvent.setup();
    setup();
    expect(await screen.findByRole("region", { name: "Project notifications" })).toHaveTextContent("Keys can now be handed over.");
    await user.click(screen.getByRole("button", { name: "Key Collection — In progress" }));
    expect(screen.queryByRole("button", { name: "Confirm keys handed over" })).not.toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Project notifications" })).toBeVisible();
  });
});
