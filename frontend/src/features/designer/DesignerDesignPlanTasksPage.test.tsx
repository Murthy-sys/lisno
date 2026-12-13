import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { MemoryRouter, useNavigate, type NavigateFunction } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { DesignPlanTask, EstimateDesignWorkspace } from "../../api/types";
import { apiClient } from "../../api/client";
import { renderWithQuery } from "../../test/render";
import { layoutRequirementsFixture } from "../../test/fixtures/designLayoutRequirements";
import { server } from "../../test/server";
import { authorizationFor } from "../../test/authFixtures";
import { projectWorkflowKeys, type DesignWorkflowView } from "../workflow/projectWorkflowApi";
import { DesignerDesignPlanTasksPage } from "./DesignerDesignPlanTasksPage";

const statusAccess = vi.hoisted(() => ({ enabled: false }));

vi.mock("../../auth/AuthProvider", () => ({
  useAuth: () => ({
    user: { id: "designer-1", role: "designer", name: "Design team" }, status: "authenticated",
    authorization: authorizationFor("designer", ["projects.design_workflow.read", "design.plan_response_tasks.read", ...(statusAccess.enabled ? ["projects.status.read" as const] : [])])
  })
}));

const acknowledgementLabel = "I acknowledge that the design flow has been handed over to me after initial payment.";

const assignedTask: DesignPlanTask = {
  id: "design-task-1",
  estimateId: "estimate-1",
  projectId: "project-1",
  projectName: "Aurora Villa",
  projectNumber: "Lisno000031",
  clientName: "Priya Shah",
  status: "assigned",
  designPlanVersion: 0,
  rooms: [{ id: "room-living", label: "Living Room" }],
  scopes: ["EL"],
  lineItems: [
    {
      catalogueId: "EL01",
      roomName: "Living Room",
      specification: "Lighting point",
      unit: "point",
      quantity: 6,
      included: true
    }
  ]
};

const secondTask: DesignPlanTask = {
  ...assignedTask,
  id: "design-task-2",
  estimateId: "estimate-2",
  projectId: "project-2",
  projectName: "Coastal Apartment",
  projectNumber: "Lisno000084",
  clientName: "Rhea Kapoor",
  status: "in_progress"
};

beforeEach(() => {
  statusAccess.enabled = false;
  server.use(
    http.get("/api/v1/estimates/:estimateId/design-plan-documents", () => HttpResponse.json({ data: { manifestHash: "a".repeat(64), readyForSubmission: true, documents: [], reviewRoundId: null } })),
    http.get("/api/v1/projects/:projectId/design-workflow", ({ params }) => HttpResponse.json({ data: uploadWorkflow(String(params.projectId)) })),
    http.get("/api/v1/admin/design-plan-response-tasks", () => HttpResponse.json({ data: [] }))
  );
  Object.defineProperty(URL, "createObjectURL", {
    configurable: true,
    value: vi.fn(() => "blob:designer-extracted-image")
  });
  Object.defineProperty(URL, "revokeObjectURL", {
    configurable: true,
    value: vi.fn()
  });
});

function emptyWorkspace(): EstimateDesignWorkspace {
  return { uploads: [], pages: [], drawings: [], revisions: [], layoutRequirements: layoutRequirementsFixture() };
}

function renderPage(initialEntry = "/designer/design-plans?estimate=estimate-1") {
  let queryClient!: QueryClient;
  let navigate!: NavigateFunction;
  function CaptureQueryClient() { queryClient = useQueryClient(); navigate = useNavigate(); return null; }
  const view = renderWithQuery(
    <MemoryRouter initialEntries={[initialEntry]}>
      <CaptureQueryClient />
      <DesignerDesignPlanTasksPage />
    </MemoryRouter>
  );
  return { ...view, queryClient, navigate };
}

function kickoffWorkflow(): DesignWorkflowView {
  const confirmedAt = "2026-09-11T09:00:00.000Z";
  const targetAt = "2026-09-14T09:00:00.000Z";
  return {
    projectId: "project-1", projectName: "Aurora Villa", serverNow: confirmedAt,
    estimateApprovalStatus: "approved",
    initialPayment: { confirmedAt, canConfirm: false, version: 1, status: "received" },
    floors: [],
    projectStages: [{
      id: "project-1:internal-kickoff", name: "Internal Kick off", type: "internal_kickoff", order: 1,
      dependencyStageIds: [], status: "in_progress", progress: 0, deadlineAt: null, deadlineTaskId: null, tasks: [],
      operational: {
        status: "in_progress", version: 1,
        availableActions: [{ id: "internal_kickoff_complete", label: "Complete Internal Kick off", actor: "designer", requiresProof: false }],
        timing: {
          state: "running", startsAt: confirmedAt, targetAt, originalTargetAt: targetAt, endsAt: null,
          slaAllowanceMs: 259200000, remainingMs: 259200000, band: "On track", clockOwner: "Designer",
          designerElapsedMs: 0, clientElapsedMs: 0
        },
        blockingReasons: [], facts: [], history: []
      }
    }]
  };
}

function uploadWorkflow(projectId = "project-1"): DesignWorkflowView {
  const workflow = kickoffWorkflow();
  const template = workflow.projectStages![0]!;
  const stages = [
    ["internal_kickoff", "Internal Kick off"],
    ["client_kickoff", "Client Kick off"],
    ["key_collection", "Key Collection"],
    ["site_measurement", "On Site Actual Measurement"],
    ["existing_furniture_dimensions", "Collection of existing furniture dimensions"],
    ["space_planning_tentative_look_feel", "Designer Uploading Space planning with Tentative look and Feel"]
  ] as const;
  return {
    ...workflow,
    projectId,
    projectName: projectId === "project-1" ? "Aurora Villa" : "Coastal Apartment",
    projectStages: stages.map(([type, name], index) => ({
      ...template, id: `${projectId}:${type}`, type, name, order: index + 1,
      dependencyStageIds: index === 5 ? stages.slice(0, 5).map(([previous]) => `${projectId}:${previous}`) : [],
      status: index === 5 ? "in_progress" : "completed", progress: index === 5 ? 0 : 100,
      operational: {
        ...template.operational!, status: index === 5 ? "in_progress" : "completed", availableActions: [],
        ...(index === 5 ? { spacePlanning: {
          estimateId: projectId === "project-1" ? "estimate-1" : "estimate-2",
          designPlanVersion: 0, reviewRoundId: null, totalImages: 0, approvedImages: 0,
          readyForCompletion: false, completedAt: null, reviewStatus: "draft"
        } } : {}),
        timing: { ...template.operational!.timing, state: index === 5 ? "not_applicable" : "completed", slaAllowanceMs: null, remainingMs: null, startsAt: null, targetAt: null, originalTargetAt: null, band: null, clockOwner: null }
      }
    }))
  };
}

function serveKickoffWorkspace(getWorkflow: () => DesignWorkflowView) {
  server.use(
    http.get("/api/v1/designer/design-plan-tasks", () => HttpResponse.json({ data: [assignedTask] })),
    http.get("/api/v1/estimates/estimate-1/design-uploads", () => HttpResponse.json({ data: emptyWorkspace() })),
    http.get("/api/v1/projects/project-1/design-workflow", () => HttpResponse.json({ data: getWorkflow() }))
  );
}

function extractedWorkspace(estimateId: string, title = "Living Room Electrical Plan"):
EstimateDesignWorkspace {
  return {
    layoutRequirements: layoutRequirementsFixture(),
    uploads: [{
      id: `upload-${estimateId}`,
      estimateId,
      leadId: "lead-1",
      originalFilename: "client-design.pdf",
      mimeType: "application/pdf",
      sizeBytes: 4096,
      uploaderId: "designer-1",
      uploadedAt: "2026-08-26T08:00:00.000Z",
      extractionStatus: "estimator_review",
      failureCode: null,
      failureMessage: null,
      canRetry: false,
      canDelete: false,
      purpose: "ordinary",
      requestReplacement: null
    }],
    pages: [{
      id: `page-${estimateId}`,
      uploadId: `upload-${estimateId}`,
      pageNumber: 1,
      width: 1200,
      height: 800
    }],
    drawings: [{
      id: `drawing-${estimateId}`,
      uploadId: `upload-${estimateId}`,
      sourcePageId: `page-${estimateId}`,
      estimateId,
      active: true,
      verified: false,
      roomId: "room-living",
      scopeSectionId: "EL",
      catalogueId: "EL01",
      mappingStatus: "auto_mapped",
      detectedTitle: title,
      displayTitle: title,
      source: "ocr",
      roomConfidence: 0.95,
      scopeConfidence: 0.96,
      ocrConfidence: 0.94,
      roomEvidence: [],
      scopeEvidence: []
    }],
    revisions: [{
      id: `revision-${estimateId}`,
      drawingId: `drawing-${estimateId}`,
      revisionNumber: 1,
      sourcePageId: `page-${estimateId}`,
      crop: { x: 0, y: 0, width: 1200, height: 800 },
      roomId: "room-living",
      scopeSectionId: "EL",
      catalogueId: "EL01",
      mappingStatus: "auto_mapped",
      label: title,
      reviewStatus: "draft",
      submittedAt: null,
      reviewerId: null,
      reviewedAt: null,
      changeSummary: null,
      annotationLayerId: null,
      annotations: null,
      replacementUploadId: null,
      replacesRevisionId: null
    }]
  };
}

describe("DesignerDesignPlanTasksPage", () => {
  it("shows the selected project's accepted workdays alongside the current stage timer", async () => {
    server.use(
      http.get("/api/v1/designer/design-plan-tasks", () => HttpResponse.json({ data: [assignedTask, secondTask] })),
      http.get("/api/v1/projects/:projectId/design-workflow", ({ params }) => {
        const projectId = String(params.projectId);
        const serverNow = "2026-09-11T09:00:00.000Z";
        return HttpResponse.json({ data: {
          ...kickoffWorkflow(), projectId,
          designerHandoff: {
            initialEstimateApproved: true, executionAvailable: true, state: "awaiting_client_schedule", designer: null,
            assignmentRevision: null, appointment: null, canSchedule: false, blockers: [],
            designCountdown: { workdays: projectId === "project-1" ? 32 : 17, tentative: false, status: "running",
              remainingMs: 86_400_000, serverNow, nextTransitionAt: null }
          }
        } satisfies DesignWorkflowView });
      })
    );
    const view = renderPage();
    expect(await screen.findByText("32 days")).toBeVisible();
    const stageTimer = screen.getByRole("timer", { name: "Internal Kick off timer" });
    const overallTiming = screen.getByLabelText("Overall design timing");
    const workflowTitle = screen.getByRole("heading", { name: "Project workflow" });
    const workspaceTitle = screen.getByRole("heading", { name: "Design plan workspace" });
    expect(workspaceTitle.compareDocumentPosition(overallTiming) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(overallTiming.compareDocumentPosition(workflowTitle) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByRole("list", { name: "Project workflow stages" })).toContainElement(stageTimer);
    expect(within(overallTiming).getByRole("timer")).toBeVisible();
    expect(stageTimer).toBeVisible();
    expect(screen.getAllByRole("timer")).toHaveLength(2);

    await act(() => view.navigate("/designer/design-plans?estimate=estimate-2"));
    expect(await screen.findByText("17 days")).toBeVisible();
    expect(screen.queryByText("32 days")).not.toBeInTheDocument();
  });

  it.each(["primary_missing_team", "primary_assigned_team", "secondary"] as const)("uses the saved measurement stage for the %s next action without another assignment", async scenario => {
    const primary = scenario !== "secondary";
    const missingTeam = scenario === "primary_missing_team";
    const blocker = "Assign a Secondary Designer in Design team to carry out onsite measurement.";
    const secondaries = missingTeam ? [] : [{ id: primary ? "designer-2" : "designer-1", name: "Secondary A" }, { id: "designer-3", name: "Secondary B" }];
    const task: DesignPlanTask = { ...assignedTask, leadId: "lead-v3", estimationWorkflowVersion: 3, quotationApproved: true,
      quotationApprovalState: "initial_current", currentQuotationApproved: true, requiresClientReapproval: false,
      quotationApprovalSource: "initial_unchanged", currentQuotationApproval: { kind: "initial_unchanged", reviewRoundId: "pre-round", estimateVersion: 4, approvedAt: "2026-10-30T09:00:00Z" }, canEditQuotation: primary };
    const workflow = uploadWorkflow();
    workflow.initialPayment = { ...workflow.initialPayment!, workflowVersion: 3, designStartedAt: "2026-10-30T10:00:00Z" };
    workflow.projectStages = workflow.projectStages!.map(stage => {
      const measurement = stage.type === "site_measurement";
      const status = stage.order < 4 ? "completed" : measurement ? "in_progress" : "not_started";
      return { ...stage, status, progress: status === "completed" ? 100 : 0,
        operational: { ...stage.operational!, status, workflowVersion: 3, spacePlanning: undefined,
          availableActions: measurement && !primary ? [{ id: "measurement_complete", label: "Complete measurement", actor: "designer", requiresProof: false }] : [],
          blockingReasons: measurement && missingTeam ? [blocker] : [],
          facts: measurement && !missingTeam ? [{ label: "Secondary Designers", value: "Secondary A, Secondary B" }] : []
        } };
    });
    server.use(
      http.get("/api/v1/designer/design-plan-tasks", () => HttpResponse.json({ data: [task] })),
      http.get("/api/v1/projects/project-1/design-workflow", () => HttpResponse.json({ data: workflow })),
      http.get("/api/v1/projects/project-1/design-team", () => HttpResponse.json({ data: { projectId: "project-1", version: 1,
        primary: { id: primary ? "designer-1" : "primary", name: "Primary Designer" }, secondaries, candidates: [], canManage: primary, requiresReason: false } }))
    );
    renderPage();
    const panel = await screen.findByRole("region", { name: "On Site Actual Measurement details" });
    const nextAction = screen.getByText("Next action").parentElement!;
    await waitFor(() => expect(nextAction).toHaveTextContent(missingTeam ? blocker : primary ? "Await completion of On Site Actual Measurement" : "Complete measurement"));
    if (missingTeam) expect(within(panel).getByText(blocker)).toBeVisible();
    else expect(within(panel).getByText("Secondary A, Secondary B")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Assign measurement team member" })).not.toBeInTheDocument();
    if (primary) expect(within(panel).queryByRole("button", { name: "Complete measurement" })).not.toBeInTheDocument();
    else expect(within(panel).getByRole("button", { name: "Complete measurement" })).toBeEnabled();
  });

  it.each([true, false])("starts operational design from an unchanged initial approval for a v3 team member, primary=%s", async primary => {
    const task: DesignPlanTask = { ...assignedTask, leadId: "lead-v3", estimationWorkflowVersion: 3, quotationApproved: true,
      quotationApprovalState: "initial_current", currentQuotationApproved: true, requiresClientReapproval: false,
      quotationApprovalSource: "initial_unchanged", currentQuotationApproval: { kind: "initial_unchanged", reviewRoundId: "pre-round", estimateVersion: 4, approvedAt: "2026-10-30T09:00:00Z" }, canEditQuotation: primary };
    const workflow = uploadWorkflow(); workflow.initialPayment = { ...workflow.initialPayment!, workflowVersion: 3, designStartedAt: "2026-10-30T10:00:00Z" };
    server.use(
      http.get("/api/v1/leads/lead-v3/estimate/designer-draft", () => HttpResponse.json({ data: null })),
      http.get("/api/v1/designer/design-plan-tasks", () => HttpResponse.json({ data: [task] })),
      http.get("/api/v1/projects/project-1/design-workflow", () => HttpResponse.json({ data: workflow })),
      http.get("/api/v1/projects/project-1/design-team", () => HttpResponse.json({ data: { projectId: "project-1", version: 1, primary: { id: "designer-1", name: "Primary Designer" }, secondaries: [{ id: "designer-2", name: "Assistant Designer" }], candidates: [], canManage: primary, requiresReason: false } })),
      http.get("/api/v1/estimates/estimate-1/design-uploads", () => HttpResponse.json({ data: emptyWorkspace() }))
    );
    renderPage();
    const projectHeader = within(await screen.findByRole("region", { name: task.projectName }));
    expect(projectHeader.getByText("Design flow", { exact: false })).toBeVisible();
    expect(projectHeader.getByText(task.clientName)).toBeVisible();
    expect(await projectHeader.findByText("Initial estimate approved. No quotation changes require Client review.")).toBeVisible();
    expect(await screen.findByRole("heading", { name: "Upload design" })).toBeVisible();
    if (primary) {
      const trigger = projectHeader.getByRole("button", { name: "Add / edit estimate items" });
      const user = userEvent.setup();
      trigger.focus();
      await user.keyboard("{Enter}");
      const drawer = await screen.findByRole("dialog", { name: "Add / edit estimate items" });
      expect(within(drawer).getByRole("radio", { name: "Add new item" })).toBeChecked();
      await waitFor(() => expect(within(drawer).getByRole("button", { name: "Continue" })).toBeEnabled());
      await user.click(within(drawer).getByRole("radio", { name: "Edit existing item" }));
      expect(within(drawer).getByRole("radio", { name: "Edit existing item" })).toBeChecked();
      expect(within(drawer).queryByRole("textbox", { name: /reason/i })).not.toBeInTheDocument();
      expect(within(drawer).getByRole("button", { name: "Continue" })).toBeEnabled();
      await user.keyboard("{Escape}");
      await waitFor(() => expect(drawer).not.toBeInTheDocument());
      await waitFor(() => expect(trigger).toHaveFocus());
      expect(screen.queryByRole("link", { name: "View saved estimation" })).not.toBeInTheDocument();
    } else {
      expect(screen.queryByRole("button", { name: "Add / edit estimate items" })).not.toBeInTheDocument();
      expect(screen.getByRole("link", { name: "View saved estimation" })).toHaveAttribute("href", "/projects/project-1/quotation");
    }
  });

  it("pauses design only after a material quotation revision and resumes after exact approval", async () => {
    const task: DesignPlanTask = { ...assignedTask, leadId: "lead-v3", estimationWorkflowVersion: 3, quotationApproved: false,
      quotationApprovalState: "revision_draft", currentQuotationApproved: false, requiresClientReapproval: true,
      quotationApprovalSource: null, currentQuotationApproval: null, canEditQuotation: true };
    const workflow = uploadWorkflow(); workflow.initialPayment = { ...workflow.initialPayment!, workflowVersion: 3, designStartedAt: "2026-10-30T10:00:00Z" };
    server.use(
      http.get("/api/v1/designer/design-plan-tasks", () => HttpResponse.json({ data: [task] })),
      http.get("/api/v1/projects/project-1/design-workflow", () => HttpResponse.json({ data: workflow })),
      http.get("/api/v1/projects/project-1/design-team", () => HttpResponse.json({ data: { projectId: "project-1", version: 1, primary: { id: "designer-1", name: "Primary Designer" }, secondaries: [], candidates: [], canManage: true, requiresReason: false } })),
      http.get("/api/v1/estimates/estimate-1/design-uploads", () => HttpResponse.json({ data: emptyWorkspace() }))
    );
    const view = renderPage();
    expect(await screen.findByText("Client approval is required for the revised quotation before design work continues.")).toBeVisible();
    expect(screen.getByRole("button", { name: "Add / edit estimate items" })).toHaveAttribute("aria-haspopup", "dialog");
    expect(screen.queryByRole("heading", { name: "Upload design" })).not.toBeInTheDocument();
    task.quotationApproved = true;
    task.quotationApprovalState = "revision_current";
    task.currentQuotationApproved = true;
    task.requiresClientReapproval = false;
    task.quotationApprovalSource = "designer_revision";
    task.currentQuotationApproval = { kind: "designer_revision", reviewRoundId: "post-round", estimateVersion: 7, approvedAt: "2026-10-31T10:00:00Z" };
    await act(async () => view.queryClient.invalidateQueries());
    expect(await screen.findByText("The revised quotation is approved. Continue the design tasks below.")).toBeVisible();
    expect(await screen.findByRole("heading", { name: "Upload design" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Add / edit estimate items" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "View estimate" })).toHaveAttribute("href", "/estimator-sales/leads/lead-v3/estimate");
  });

  it("fails closed when current quotation approval fields are missing", async () => {
    const task: DesignPlanTask = { ...assignedTask, estimationWorkflowVersion: 3, canEditQuotation: true, leadId: "lead-v3" };
    server.use(http.get("/api/v1/designer/design-plan-tasks", () => HttpResponse.json({ data: [task] })));
    renderPage();
    expect(await screen.findByRole("alert")).toHaveTextContent("The current quotation approval could not be verified");
    expect(screen.queryByRole("form", { name: "Complete Internal Kick off" })).not.toBeInTheDocument();
  });
  it("shows acknowledgement after payment and saves the Designer receipt of the design flow with evidence", async () => {
    let completed = false;
    let workflowReads = 0;
    const submissions: string[] = [];
    const post = vi.spyOn(apiClient, "post");
    const reads = vi.spyOn(apiClient, "get");
    serveKickoffWorkspace(() => {
      workflowReads += 1;
      const workflow = kickoffWorkflow();
      if (completed) {
        const stage = workflow.projectStages![0]!;
        stage.status = "completed";
        stage.progress = 100;
        stage.operational!.status = "completed";
        stage.operational!.version = 2;
        stage.operational!.availableActions = [];
        stage.operational!.timing.state = "completed";
        stage.operational!.timing.endsAt = "2026-09-11T09:10:00.000Z";
        stage.operational!.history = [{
          id: "kickoff-completed", action: "internal_kickoff_complete", actorName: "Design team", actorRole: "designer",
          onBehalfOfClient: false, at: "2026-09-11T09:10:00.000Z", note: "", proofAvailable: true
        }];
      }
      return workflow;
    });
    server.use(http.post("/api/v1/projects/project-1/design-workflow/actions", ({ request }) => {
      submissions.push(new URL(request.url).pathname);
      completed = true;
      return HttpResponse.json({ data: { version: 2 } });
    }));
    const user = userEvent.setup();

    renderPage();

    const checkbox = await screen.findByRole("checkbox", { name: acknowledgementLabel });
    expect(checkbox).toBeVisible();
    expect(checkbox).toBeRequired();
    expect(screen.getByRole("button", { name: "Collapse Internal Kick off" })).toHaveAttribute("aria-expanded", "true");
    expect(screen.queryByRole("button", { name: "Close stage details" })).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Acknowledgement and completion" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Internal Kick off — In progress" })).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByLabelText(/Meeting conducted at/)).toBeVisible();
    const save = screen.getByRole("button", { name: "Complete and save Internal Kick off" });
    expect(save).toBeVisible();
    expect(save).toBeDisabled();
    expect(screen.getByRole("timer", { name: "Internal Kick off timer" })).toHaveAttribute("dateTime", "2026-09-14T09:00:00.000Z");
    expect(screen.getAllByRole("timer")).toHaveLength(1);
    expect(within(screen.getByRole("region", { name: "Internal Kick off details" })).queryByRole("timer")).not.toBeInTheDocument();
    const progress = screen.getByRole("region", { name: "Stage actions" });
    const stageBar = screen.getByRole("list", { name: "Project workflow stages" });
    const selectedProject = screen.getByRole("region", { name: "Selected project workspace" });
    expect(screen.queryByRole("region", { name: "Assigned projects" })).not.toBeInTheDocument();
    expect(within(selectedProject).getByText("Project ID: Lisno000031")).toBeVisible();
    expect(stageBar.compareDocumentPosition(selectedProject) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(selectedProject).toContainElement(progress);
    expect(selectedProject).toContainElement(screen.getByRole("form", { name: "Complete Internal Kick off" }));
    expect(selectedProject).not.toContainElement(screen.getByRole("timer"));
    expect(screen.queryByRole("heading", { name: "Project progress" })).not.toBeInTheDocument();
    expect(within(selectedProject).getByText("Complete Internal Kick off", { selector: "dd" })).toBeVisible();
    expect(screen.queryByRole("heading", { name: "Upload design" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Upload 3D layout" })).not.toBeInTheDocument();
    expect(screen.queryByLabelText("3D layout file")).not.toBeInTheDocument();
    expect(screen.queryByText(/Design (?:plan v|version)/i)).not.toBeInTheDocument();
    expect(screen.getAllByRole("form", { name: "Complete Internal Kick off" })).toHaveLength(1);
    expect(screen.queryByRole("region", { name: "Recorded stage details" })).not.toBeInTheDocument();
    expect(submissions).toHaveLength(0);
    expect(reads.mock.calls.some(([path]) => path.includes("/design-uploads"))).toBe(false);
    expect(workflowReads).toBe(1);

    await user.click(checkbox);
    fireEvent.change(screen.getByLabelText(/Meeting conducted at/), { target: { value: "2026-09-11T14:30" } });
    expect(checkbox).toBeChecked();
    expect(screen.getByLabelText(/Meeting conducted at/)).toHaveValue("2026-09-11T14:30");
    expect(save).toBeEnabled();
    await user.click(screen.getByRole("button", { name: "Collapse Internal Kick off" }));
    expect(screen.getByRole("button", { name: "Expand Internal Kick off" })).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("checkbox", { name: acknowledgementLabel })).not.toBeInTheDocument();
    expect(screen.getByRole("timer")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Expand Internal Kick off" }));
    expect(screen.getByRole("checkbox", { name: acknowledgementLabel })).toBeChecked();
    expect(screen.getByLabelText(/Meeting conducted at/)).toHaveValue("2026-09-11T14:30");
    expect(save).toBeEnabled();
    fireEvent.submit(screen.getByRole("form", { name: "Complete Internal Kick off" }));

    await waitFor(() => expect(submissions).toHaveLength(1));
    expect(submissions).toEqual(["/api/v1/projects/project-1/design-workflow/actions"]);
    expect(post).toHaveBeenCalledWith("/projects/project-1/design-workflow/actions", expect.objectContaining({
      action: "internal_kickoff_complete", stageId: "project-1:internal-kickoff", expectedVersion: 1,
      data: { designHandoverAcknowledged: true, meetingAt: new Date("2026-09-11T14:30").toISOString() }
    }), { showGlobalLoader: false });
    expect(await screen.findByRole("button", { name: "Internal Kick off — Completed" })).toBeVisible();
    await waitFor(() => expect(screen.queryByRole("timer")).not.toBeInTheDocument());
    expect(screen.queryByRole("checkbox", { name: acknowledgementLabel })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Complete and save Internal Kick off" })).not.toBeInTheDocument();
    expect(workflowReads).toBeGreaterThan(1);
  });

  it("switches the top workflow with its project without leaking the previous timer or acknowledgement draft", async () => {
    let releaseWorkflow!: () => void;
    const pendingWorkflow = new Promise<void>((resolve) => { releaseWorkflow = resolve; });
    const secondWorkflow = kickoffWorkflow();
    secondWorkflow.projectId = "project-2";
    secondWorkflow.projectName = "Coastal Apartment";
    const nextStage = secondWorkflow.projectStages![0]!;
    nextStage.id = "project-2:internal-kickoff";
    nextStage.operational!.timing.remainingMs = 86_400_000;
    nextStage.operational!.timing.targetAt = "2026-09-12T09:00:00.000Z";
    server.use(
      http.get("/api/v1/designer/design-plan-tasks", () => HttpResponse.json({ data: [assignedTask, secondTask] })),
      http.get("/api/v1/estimates/:estimateId/design-uploads", () => HttpResponse.json({ data: emptyWorkspace() })),
      http.get("/api/v1/projects/:projectId/design-workflow", async ({ params }) => {
        if (params.projectId === "project-2") {
          await pendingWorkflow;
          return HttpResponse.json({ data: secondWorkflow });
        }
        return HttpResponse.json({ data: kickoffWorkflow() });
      })
    );
    const user = userEvent.setup();
    const { navigate } = renderPage();
    await user.click(await screen.findByRole("checkbox", { name: acknowledgementLabel }));
    fireEvent.change(screen.getByLabelText(/Meeting conducted at/), { target: { value: "2026-09-11T14:30" } });
    await act(async () => navigate("/designer/design-plans?estimate=estimate-2"));
    expect(screen.getByText("Loading project stages and deadlines…")).toBeVisible();
    expect(screen.queryByRole("timer")).not.toBeInTheDocument();
    expect(screen.queryByDisplayValue("2026-09-11T14:30")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("3D layout file")).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Upload design" })).not.toBeInTheDocument();
    releaseWorkflow();
    await screen.findByRole("checkbox", { name: acknowledgementLabel });
    expect(screen.getAllByRole("region", { name: "Stage actions" })).toHaveLength(1);
    expect(screen.getAllByRole("form", { name: "Complete Internal Kick off" })).toHaveLength(1);
    expect(screen.getByLabelText(/Meeting conducted at/)).toHaveValue("");
    expect(screen.getByRole("timer")).toHaveAttribute("dateTime", "2026-09-12T09:00:00.000Z");
    expect(screen.getByRole("checkbox", { name: acknowledgementLabel })).not.toBeChecked();
    expect(within(screen.getByRole("region", { name: "Selected project workspace" })).getByRole("heading", { name: "Coastal Apartment" })).toBeVisible();
  });

  it("refreshes the overall and kickoff clocks together at both weekend boundaries", async () => {
    const snapshots = [
      ["2026-12-05T07:29:59Z", "2026-12-05T07:30:00Z", "running"],
      ["2026-12-06T18:29:59Z", "2026-12-06T18:30:00Z", "paused"],
      ["2026-12-06T18:30:00Z", "2026-12-12T07:30:00Z", "running"]
    ] as const;
    let reads = 0;
    serveKickoffWorkspace(() => {
      const [serverNow, nextTransitionAt, state] = snapshots[Math.min(reads++, 2)]!;
      const workflow = kickoffWorkflow();
      workflow.serverNow = serverNow;
      const extra = reads === 1 ? 1_000 : 0;
      workflow.designerHandoff = {
        initialEstimateApproved: true, executionAvailable: true, state: "awaiting_client_schedule", designer: null,
        assignmentRevision: null, appointment: null, canSchedule: false, blockers: [],
        designCountdown: { workdays: 15, tentative: false, status: state, remainingMs: 864_000_000 + extra, serverNow, nextTransitionAt }
      };
      Object.assign(workflow.projectStages![0]!.operational!.timing, {
        state, nextTransitionAt, remainingMs: 86_400_000 + extra, targetAt: "2026-12-07T18:30:00Z"
      });
      return workflow;
    });
    renderPage();
    const total = await screen.findByRole("timer", { name: "Overall Design time remaining" });
    const kickoff = screen.getByRole("timer", { name: "Internal Kick off timer" });
    await waitFor(() => expect(screen.getAllByText(/Paused for weekend/)).toHaveLength(2), { timeout: 2500 });
    expect(total).toHaveTextContent("10d 00:00:00");
    expect(kickoff).toHaveTextContent("1d 00:00:00");
    await waitFor(() => expect(screen.queryByText(/Paused for weekend/)).not.toBeInTheDocument(), { timeout: 2500 });
    await waitFor(() => expect(kickoff).toHaveTextContent("23:59:59"), { timeout: 2500 });
    expect(total).toHaveTextContent("9d 23:59:59");
    expect(reads).toBe(3);
  }, 9000);

  it("shows a server-started kickoff before payment while keeping completion locked and overall expiry visible", async () => {
    const workflow = kickoffWorkflow();
    workflow.initialPayment = { confirmedAt: null, canConfirm: false, version: 0, status: "awaiting_payment" };
    workflow.designerHandoff = {
      initialEstimateApproved: true, executionAvailable: true, state: "awaiting_client_schedule", designer: null,
      assignmentRevision: null, appointment: null, canSchedule: false, blockers: [],
      designCountdown: { workdays: 17, tentative: false, status: "overdue", remainingMs: 0, serverNow: workflow.serverNow, nextTransitionAt: null }
    };
    workflow.projectStages![0]!.operational!.availableActions[0]!.disabledReason = "Initial payment is pending.";
    serveKickoffWorkspace(() => workflow);
    renderPage();
    expect(await screen.findByRole("timer", { name: "Internal Kick off timer" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Complete Internal Kick off" })).toBeDisabled();
    expect(within(screen.getByLabelText("Overall design timing")).getByText("Overdue")).toBeVisible();
  });

  it("keeps the kickoff completion action visible with the payment requirement before confirmation", async () => {
    const workflow = kickoffWorkflow();
    const reason = "Super Admin must mark the initial payment received before Internal Kick off can be completed.";
    workflow.initialPayment = { confirmedAt: null, canConfirm: false, version: 0, status: "awaiting_payment" };
    const operational = workflow.projectStages![0]!.operational!;
    operational.version = 0;
    operational.timing = { ...operational.timing, state: "waiting", startsAt: null, targetAt: null, originalTargetAt: null, remainingMs: null, band: null };
    operational.availableActions[0]!.disabledReason = reason;
    serveKickoffWorkspace(() => workflow);

    renderPage();

    const completion = await screen.findByRole("button", { name: "Complete Internal Kick off" });
    expect(completion).toBeVisible();
    expect(completion).toBeDisabled();
    expect(completion).toHaveAccessibleDescription(reason);
    expect(screen.getByText(reason)).toBeVisible();
    expect(screen.getByRole("button", { name: "Collapse Internal Kick off" })).toHaveAttribute("aria-expanded", "true");
    expect(screen.queryByRole("checkbox", { name: acknowledgementLabel })).not.toBeInTheDocument();
    expect(screen.queryByRole("form", { name: "Complete Internal Kick off" })).not.toBeInTheDocument();
  });

  it("does not manufacture kickoff completion controls when the backend grants no completion action", async () => {
    const workflow = kickoffWorkflow();
    workflow.projectStages![0]!.operational!.availableActions = [];
    serveKickoffWorkspace(() => workflow);

    renderPage();

    const stage = await screen.findByRole("button", { name: "Internal Kick off — In progress" });
    expect(stage).toHaveAttribute("aria-expanded", "true");
    expect(screen.queryByRole("checkbox", { name: acknowledgementLabel })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Complete.*Internal Kick off/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("form", { name: "Complete Internal Kick off" })).not.toBeInTheDocument();
  });

  it("updates the next action from saved stages and unlocks design upload only after the predecessors complete", async () => {
    let workflow = kickoffWorkflow();
    const uploadReads: string[] = [];
    serveKickoffWorkspace(() => workflow);
    server.use(http.get("/api/v1/estimates/:estimateId/design-uploads", ({ params }) => {
      uploadReads.push(String(params.estimateId));
      return HttpResponse.json({ data: emptyWorkspace() });
    }));
    const { queryClient } = renderPage();
    const selected = await screen.findByRole("region", { name: "Selected project workspace" });
    await within(selected).findByText("Complete Internal Kick off", { selector: "dd" });
    expect(uploadReads).toEqual([]);

    workflow = uploadWorkflow();
    const clientKickoff = workflow.projectStages![1]!;
    clientKickoff.status = "in_progress";
    clientKickoff.operational!.status = "in_progress";
    clientKickoff.operational!.availableActions = [{ id: "client_kickoff_request", label: "Request Client Kick off", actor: "designer", requiresProof: false }];
    await act(async () => { await queryClient.invalidateQueries({ queryKey: projectWorkflowKeys.designWorkflow("project-1") }); });
    expect(await within(selected).findByText("Request Client Kick off", { selector: "dd" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Upload 3D layout" })).not.toBeInTheDocument();
    expect(uploadReads).toEqual([]);

    workflow = uploadWorkflow();
    await act(async () => { await queryClient.invalidateQueries({ queryKey: projectWorkflowKeys.designWorkflow("project-1") }); });
    expect(await screen.findByLabelText("3D layout file")).toBeVisible();
    expect(within(selected).getByText("Upload the design plan", { selector: "dd" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Designer Uploading Space planning with Tentative look and Feel — In progress" })).toHaveAttribute("aria-current", "step");
    await waitFor(() => expect(uploadReads).toEqual(["estimate-1"]));
  });

  it("shows render preparation for an assigned v0 plan and uploads the file by keyboard", async () => {
    const user = userEvent.setup();
    const uploads: string[] = [];
    const uploadSpy = vi.spyOn(apiClient, "postMultipartWithProgress");
    let workflowReads = 0;
    let taskReads = 0;
    server.use(
      http.get("/api/v1/designer/design-plan-tasks", () => {
        taskReads += 1;
        return HttpResponse.json({ data: [assignedTask] });
      }),
      http.get("/api/v1/projects/project-1/design-workflow", () => {
        workflowReads += 1;
        return HttpResponse.json({ data: uploadWorkflow() });
      }),
      http.get("/api/v1/estimates/estimate-1/design-uploads", () => HttpResponse.json({ data: emptyWorkspace() })),
      http.post("/api/v1/estimates/estimate-1/design-uploads", () => {
        uploads.push("received");
        return HttpResponse.json({ data: { id: "upload-1", estimateId: "estimate-1" } });
      })
    );
    renderPage();

    const stage = await screen.findByRole("button", { name: "Designer Uploading Space planning with Tentative look and Feel — In progress" });
    expect(stage).toHaveAttribute("aria-current", "step");
    expect(within(screen.getByRole("region", { name: "Selected project workspace" })).getByText("Upload the design plan", { selector: "dd" })).toBeVisible();
    await user.click(stage);
    const planning = screen.getByRole("group", { name: "Space planning completion" });
    expect(within(planning).getByRole("status")).toHaveTextContent("Prepare layouts for Client review");
    expect(screen.queryByRole("button", { name: "Complete space planning" })).not.toBeInTheDocument();
    const fileInput = screen.getByLabelText<HTMLInputElement>("3D layout file");
    fileInput.focus();
    expect(fileInput).toHaveFocus();
    await user.upload(fileInput, new File(["plan"], "aurora-plan.pdf", { type: "application/pdf" }));
    const uploadButton = screen.getByRole("button", { name: "Upload 3D layout" });
    uploadButton.focus();
    await user.keyboard("{Enter}");
    await waitFor(() => expect(uploads).toEqual(["received"]));
    expect(uploadSpy).toHaveBeenCalledWith("/estimates/estimate-1/design-uploads", expect.any(FormData), expect.any(Function), { showGlobalLoader: false });
    expect((uploadSpy.mock.calls[0]![1] as FormData).get("file")).toMatchObject({ name: "aurora-plan.pdf", type: "application/pdf" });
    await waitFor(() => expect(workflowReads).toBeGreaterThan(1));
    await waitFor(() => expect(taskReads).toBeGreaterThan(1));
  });

  it("does not request or show design uploads while the selected workflow is loading", async () => {
    let release!: () => void;
    const pending = new Promise<void>((resolve) => { release = resolve; });
    const reads = vi.spyOn(apiClient, "get");
    server.use(
      http.get("/api/v1/designer/design-plan-tasks", () => HttpResponse.json({ data: [assignedTask] })),
      http.get("/api/v1/projects/project-1/design-workflow", async () => { await pending; return HttpResponse.json({ data: uploadWorkflow() }); }),
      http.get("/api/v1/estimates/estimate-1/design-uploads", () => HttpResponse.json({ data: emptyWorkspace() }))
    );
    renderPage();
    try {
      expect(await screen.findByText("Loading project workflow…")).toBeVisible();
      expect(screen.queryByRole("button", { name: "Upload 3D layout" })).not.toBeInTheDocument();
      expect(screen.queryByLabelText("3D layout file")).not.toBeInTheDocument();
      expect(screen.queryByText(/Design version/)).not.toBeInTheDocument();
      expect(reads.mock.calls.some(([path]) => path.includes("/design-uploads"))).toBe(false);
    } finally { release(); }
    expect(await screen.findByRole("button", { name: "Upload 3D layout" })).toBeVisible();
  });

  it("requires a workflow reload after an initial error and fails closed without querying design files", async () => {
    const reads = vi.spyOn(apiClient, "get");
    server.use(
      http.get("/api/v1/designer/design-plan-tasks", () => HttpResponse.json({ data: [assignedTask] })),
      http.get("/api/v1/projects/project-1/design-workflow", () => HttpResponse.json({ error: { code: "UNAVAILABLE", message: "Workflow unavailable" } }, { status: 503 }))
    );
    renderPage();
    expect(await screen.findByText("Refresh the project workflow")).toBeVisible();
    expect(screen.getByRole("button", { name: "Reload workflow" })).toBeVisible();
    expect(screen.queryByRole("heading", { name: /Upload design/ })).not.toBeInTheDocument();
    expect(screen.queryByLabelText("3D layout file")).not.toBeInTheDocument();
    expect(reads.mock.calls.some(([path]) => path.includes("/design-uploads"))).toBe(false);
  });

  it.each(["blocked", "paused", "missing_operational", "foreign_source", "unconfirmed_payment", "unassigned"] as const)("keeps reached Space planning images read-only when %s", async (state) => {
    const workflow = uploadWorkflow();
    const stage = workflow.projectStages![5]!;
    if (state === "blocked") {
      stage.operational!.status = "blocked";
      stage.operational!.blockingReasons = ["Site access must be restored before preparing drawings."];
    } else if (state === "paused") stage.operational!.timing.state = "paused";
    else if (state === "missing_operational") delete stage.operational;
    else if (state === "foreign_source") stage.operational!.spacePlanning!.estimateId = "another-estimate";
    else if (state === "unconfirmed_payment") workflow.initialPayment!.confirmedAt = null;
    server.use(
      http.get("/api/v1/designer/design-plan-tasks", () => HttpResponse.json({ data: [{ ...assignedTask, status: state === "unassigned" ? "pending_assignment" : "in_progress" }] })),
      http.get("/api/v1/projects/project-1/design-workflow", () => HttpResponse.json({ data: workflow })),
      http.get("/api/v1/estimates/estimate-1/design-uploads", () => HttpResponse.json({ data: extractedWorkspace("estimate-1") })),
      http.get("/api/v1/estimate-design-revisions/:revisionId/image", () => new HttpResponse(new Uint8Array([137, 80, 78, 71]), { headers: { "Content-Type": "image/png" } }))
    );
    renderPage();
    expect(await screen.findByRole("article", { name: "Living Room Electrical Plan drawing" })).toBeVisible();
    expect(screen.getByRole("heading", { name: "Design review" })).toBeVisible();
    expect(screen.queryByRole("heading", { name: "Upload design" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Upload 3D layout" })).not.toBeInTheDocument();
    expect(screen.queryByLabelText("3D layout file")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Submit drawings to client" })).not.toBeInTheDocument();
    if (state === "blocked") expect(screen.getByText("Site access must be restored before preparing drawings.", { selector: "dd" })).toBeVisible();
    if (state === "foreign_source") expect(screen.getByText("Project design source is unavailable for this estimate", { selector: "dd" })).toBeVisible();
    if (state === "unconfirmed_payment") expect(screen.getByText("Await initial payment confirmation", { selector: "dd" })).toBeVisible();
    if (state === "unassigned") expect(screen.getByText("Await Designer assignment", { selector: "dd" })).toBeVisible();
  });

  it.each([false, true])("uses upload eligibility independently of pending furniture review when upload blockers are present: %s", async (blocked) => {
    const workflow = uploadWorkflow();
    const furniture = workflow.projectStages!.find((stage) => stage.type === "existing_furniture_dimensions")!;
    const upload = workflow.projectStages!.find((stage) => stage.type === "space_planning_tentative_look_feel")!.operational!;
    furniture.status = "in_progress";
    furniture.operational!.status = "in_progress";
    furniture.operational!.timing = { ...furniture.operational!.timing, state: "running", designerElapsedMs: 300_000, remainingMs: null };
    upload.timing = { ...upload.timing, state: "waiting", startsAt: null, remainingMs: null };
    const submissionBlocker = "Obtain Client approval of furniture dimensions before submission.";
    upload.spacePlanning!.completionBlockingReasons = [submissionBlocker];
    if (blocked) upload.blockingReasons = ["Restore site access before preparing the upload."];
    serveKickoffWorkspace(() => workflow);
    server.use(
      http.get("/api/v1/estimates/estimate-1/design-uploads", () => HttpResponse.json({ data: extractedWorkspace("estimate-1") })),
      http.get("/api/v1/estimate-design-revisions/:revisionId/image", () => new HttpResponse(new Uint8Array([137, 80, 78, 71]), { headers: { "Content-Type": "image/png" } }))
    );
    renderPage();

    expect(await screen.findByRole("button", { name: "Client Kick off — Completed" })).toBeVisible();
    expect(screen.getByRole("timer", { name: /furniture dimensions elapsed time/i })).toBeVisible();
    expect(screen.getByText("Waiting for Collection of existing furniture dimensions")).toBeVisible();
    if (blocked) {
      expect(screen.queryByLabelText("3D layout file")).not.toBeInTheDocument();
    } else {
      expect(await screen.findByLabelText("3D layout file")).toBeEnabled();
      expect(screen.getByRole("heading", { name: "Upload design" })).toBeVisible();
      const submit = await screen.findByRole("button", { name: "Submit drawings to client" });
      expect(submit).toBeDisabled();
      expect(submit).toHaveAccessibleDescription(submissionBlocker);
    }
  });

  it("allows design upload while the stage timer is paused for the weekend", async () => {
    const workflow = uploadWorkflow();
    const upload = workflow.projectStages![5]!.operational!;
    workflow.serverNow = "2026-09-12T09:00:00.000Z";
    upload.timing = { ...upload.timing, state: "paused", nextTransitionAt: "2026-09-14T00:00:00.000Z",
      remainingMs: 86_400_000, slaAllowanceMs: 172_800_000, targetAt: "2026-09-15T00:00:00.000Z" };
    serveKickoffWorkspace(() => workflow);
    renderPage();

    expect(await screen.findByRole("heading", { name: "Upload design" })).toBeVisible();
    expect(screen.getByText("Paused for weekend")).toBeVisible();
    expect(await screen.findByLabelText("3D layout file")).toBeEnabled();
    expect(screen.queryByText("Project work is paused", { selector: "dd" })).not.toBeInTheDocument();
  });

  it("keeps existing extracted images but removes editing after a background workflow refresh fails", async () => {
    let unavailable = false;
    server.use(
      http.get("/api/v1/designer/design-plan-tasks", () => HttpResponse.json({ data: [{ ...assignedTask, status: "in_progress" }] })),
      http.get("/api/v1/projects/project-1/design-workflow", () => unavailable ? HttpResponse.json({ error: { code: "UNAVAILABLE", message: "Workflow unavailable" } }, { status: 503 }) : HttpResponse.json({ data: uploadWorkflow() })),
      http.get("/api/v1/estimates/estimate-1/design-uploads", () => HttpResponse.json({ data: extractedWorkspace("estimate-1") })),
      http.get("/api/v1/estimate-design-revisions/:revisionId/image", () => new HttpResponse(new Uint8Array([137, 80, 78, 71]), { headers: { "Content-Type": "image/png" } }))
    );
    const { queryClient } = renderPage();
    await screen.findByRole("article", { name: "Living Room Electrical Plan drawing" });
    expect(screen.getByLabelText("3D layout file")).toBeVisible();
    unavailable = true;
    await act(async () => { await queryClient.invalidateQueries({ queryKey: projectWorkflowKeys.designWorkflow("project-1") }); });
    expect(await screen.findByText("Refresh the project workflow")).toBeVisible();
    expect(screen.getByRole("heading", { name: "Design review" })).toBeVisible();
    expect(screen.getByRole("article", { name: "Living Room Electrical Plan drawing" })).toBeVisible();
    expect(screen.queryByLabelText("3D layout file")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Upload 3D layout" })).not.toBeInTheDocument();
  });

  it("clears the selected design file when switching from eligible Space planning to an earlier project stage", async () => {
    let release!: () => void;
    const pending = new Promise<void>((resolve) => { release = resolve; });
    const uploadReads: string[] = [];
    const coastal = kickoffWorkflow();
    coastal.projectId = "project-2"; coastal.projectName = "Coastal Apartment";
    coastal.projectStages![0]!.id = "project-2:internal-kickoff";
    coastal.projectStages![0]!.operational!.timing.targetAt = "2026-09-12T09:00:00.000Z";
    server.use(
      http.get("/api/v1/designer/design-plan-tasks", () => HttpResponse.json({ data: [assignedTask, secondTask] })),
      http.get("/api/v1/projects/:projectId/design-workflow", async ({ params }) => {
        if (params.projectId === "project-2") { await pending; return HttpResponse.json({ data: coastal }); }
        return HttpResponse.json({ data: uploadWorkflow() });
      }),
      http.get("/api/v1/estimates/:estimateId/design-uploads", ({ params }) => { uploadReads.push(String(params.estimateId)); return HttpResponse.json({ data: emptyWorkspace() }); })
    );
    const user = userEvent.setup();
    const { navigate } = renderPage();
    await user.upload(await screen.findByLabelText("3D layout file"), new File(["Aurora design"], "aurora-only.pdf", { type: "application/pdf" }));
    expect(screen.getByRole("button", { name: "Upload 3D layout" })).toBeEnabled();
    await act(async () => navigate("/designer/design-plans?estimate=estimate-2"));
    expect(screen.queryByLabelText("3D layout file")).not.toBeInTheDocument();
    expect(screen.queryByRole("timer")).not.toBeInTheDocument();
    expect(screen.queryByText(/Design version/)).not.toBeInTheDocument();
    release();
    await screen.findByRole("checkbox", { name: acknowledgementLabel });
    expect(screen.getByRole("timer")).toHaveAttribute("dateTime", "2026-09-12T09:00:00.000Z");
    expect(screen.queryByRole("button", { name: "Upload 3D layout" })).not.toBeInTheDocument();
    expect(uploadReads).toEqual(["estimate-1"]);
    await act(async () => navigate(-1));
    const file = await screen.findByLabelText<HTMLInputElement>("3D layout file");
    expect(screen.getByRole("button", { name: "Upload 3D layout" })).toBeDisabled();
    expect(screen.queryByRole("timer")).not.toBeInTheDocument();
  });

  it("makes the assigned project and Upload Design action the primary workspace", async () => {
    const requests: string[] = [];
    server.use(
      http.get("/api/v1/designer/design-plan-tasks", ({ request }) => {
        requests.push(new URL(request.url).pathname);
        return HttpResponse.json({ data: [assignedTask] });
      }),
      http.get("/api/v1/estimates/estimate-1/design-uploads", ({ request }) => {
        requests.push(new URL(request.url).pathname);
        return HttpResponse.json({ data: emptyWorkspace() });
      })
    );

    renderPage();

    expect(
      await screen.findByRole("heading", { name: "Design plan workspace" })
    ).toBeVisible();
    expect(screen.getByRole("link", { name: "Back to dashboard" })).toHaveAttribute(
      "href",
      "/designer"
    );
    // The upload action lives on the workspace panel alone, never in the header.
    expect(await screen.findAllByRole("button", { name: "Upload 3D layout" })).toHaveLength(1);
    expect(screen.queryByRole("link", { name: "Upload design" }))
      .not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Assigned projects" })).not.toBeInTheDocument();
    const workspace = screen.getByRole("region", {
      name: "Selected project workspace"
    });
    expect(within(workspace).getByText("Upload the design plan")).toBeVisible();
    expect(
      within(workspace).getByRole("heading", { name: "Upload design" })
    ).toBeVisible();
    expect(screen.getByLabelText("3D layout file")).toHaveAttribute(
      "accept",
      expect.stringContaining("application/pdf")
    );
    expect(screen.getByRole("button", { name: "Upload 3D layout" })).toBeDisabled();
    const designSection = screen.getByRole("region", { name: "Upload design" });
    expect(within(designSection).getByText(/Design version/)).toBeVisible();
    expect(screen.getAllByText(/Design version/)).toHaveLength(1);
    expect(within(screen.getByRole("region", { name: "Aurora Villa" })).queryByText(/Design version/)).not.toBeInTheDocument();
    expect(screen.queryByText(/ready for action/)).not.toBeInTheDocument();
    expect(requests).toEqual([
      "/api/v1/designer/design-plan-tasks",
      "/api/v1/estimates/estimate-1/design-uploads"
    ]);
  });

  it("makes request-scoped replacement primary when the Client has an open plan request", async () => {
    server.use(
      http.get("/api/v1/designer/design-plan-tasks", () => HttpResponse.json({ data: [{ ...assignedTask, status: "changes_requested" }] })),
      http.get("/api/v1/estimates/estimate-1/design-uploads", () => HttpResponse.json({ data: emptyWorkspace() })),
      http.get("/api/v1/estimate-plan-change-requests", () => HttpResponse.json({ data: [{
        id: "request-1",
        estimateId: "estimate-1",
        uploadId: "upload-1",
        sourcePageId: "page-1",
        clientId: "client-1",
        version: 2,
        summary: "Revise the false ceiling",
        status: "open",
        unassigned: false,
        targetCount: 1,
        targets: [{ drawingId: "drawing-1", status: "open" }],
        createdAt: "2026-09-21T08:00:00.000Z"
      }] })),
      http.get("/api/v1/estimate-plan-pages/page-1/current-image", () => new HttpResponse(null, { status: 404 }))
    );

    renderPage();

    expect(await screen.findByRole("heading", { name: "Plan change requests" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Add a new design page" })).toBeVisible();
    expect(screen.queryByLabelText("3D layout file")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("New design page file")).not.toBeInTheDocument();
    expect(screen.getByText(/Use the plan change request above to replace the marked page/)).toBeVisible();
  });

  it("shows extracted images as a visible Designer gallery", async () => {
    server.use(
      http.get("/api/v1/designer/design-plan-tasks", () =>
        HttpResponse.json({ data: [{ ...assignedTask, status: "in_progress" }] })
      ),
      http.get("/api/v1/estimates/estimate-1/design-uploads", () =>
        HttpResponse.json({ data: extractedWorkspace("estimate-1") })
      ),
      http.get("/api/v1/estimate-design-revisions/revision-estimate-1/image", () =>
        new HttpResponse(new Uint8Array([137, 80, 78, 71]), {
          headers: { "Content-Type": "image/png" }
        })
      )
    );

    renderPage();

    expect(
      await screen.findByRole("heading", { name: "Extracted images" })
    ).toBeVisible();
    expect(screen.getByText("1 image")).toBeVisible();
    expect(
      await screen.findByRole("img", { name: "Living Room Electrical Plan thumbnail" })
    ).toHaveAttribute("src", "blob:designer-extracted-image");
    const drawing = screen.getByRole("article", {
      name: "Living Room Electrical Plan drawing"
    });
    expect(within(drawing).getByRole("button", { name: "Preview" })).toBeEnabled();
  });

  it("does not render the same extracted crop twice during a workspace refresh", async () => {
    const workspace = extractedWorkspace("estimate-1");
    const drawing = workspace.drawings[0]!;
    const revision = workspace.revisions[0]!;
    workspace.drawings.push({ ...drawing, id: "duplicate-drawing" });
    workspace.revisions.push({ ...revision, id: "duplicate-revision", drawingId: "duplicate-drawing" });
    server.use(
      http.get("/api/v1/designer/design-plan-tasks", () =>
        HttpResponse.json({ data: [{ ...assignedTask, status: "in_progress" }] })
      ),
      http.get("/api/v1/estimates/estimate-1/design-uploads", () =>
        HttpResponse.json({ data: workspace })
      ),
      http.get("/api/v1/estimate-design-revisions/:revisionId/image", () =>
        new HttpResponse(new Uint8Array([137, 80, 78, 71]), {
          headers: { "Content-Type": "image/png" }
        })
      )
    );

    renderPage();

    expect(await screen.findByRole("heading", { name: "Extracted images" })).toBeVisible();
    expect(screen.getByText("1 image")).toBeVisible();
    expect(screen.getAllByRole("article", { name: /drawing$/i })).toHaveLength(1);
  });

  it("maps line items to the canonical room when the estimate label uses an alias", async () => {
    const aliasedTask: DesignPlanTask = {
      ...assignedTask,
      rooms: [{ id: "room-living", label: "Living Room", aliases: ["living-room"] }],
      lineItems: [{ ...assignedTask.lineItems[0]!, roomName: "  LIVING-ROOM  " }]
    };
    server.use(
      http.get("/api/v1/designer/design-plan-tasks", () =>
        HttpResponse.json({ data: [{ ...aliasedTask, status: "in_progress" }] })
      ),
      http.get("/api/v1/estimates/estimate-1/design-uploads", () =>
        HttpResponse.json({ data: extractedWorkspace("estimate-1") })
      ),
      http.get("/api/v1/estimate-design-revisions/:revisionId/image", () =>
        new HttpResponse(new Uint8Array([137, 80, 78, 71]), {
          headers: { "Content-Type": "image/png" }
        })
      )
    );
    const user = userEvent.setup();

    renderPage();

    const drawing = await screen.findByRole("article", { name: /drawing$/i });
    await user.click(within(drawing).getByRole("button", { name: /More actions/ }));
    await user.click(screen.getByRole("menuitem", { name: "Change estimate item" }));
    expect(await screen.findByRole("option", { name: /EL01.*Light \/ fan \/ switch points.*Electrical/i })).toBeVisible();
  });

  it("offers configured Main Lines by room ID and saved basket name", async () => {
    const configuredTask: DesignPlanTask = {
      ...assignedTask, status: "in_progress", scopes: [], selectedMainBasketIds: ["basket-joinery"],
      lineItems: [{
        source: "configuration", catalogueId: "line-carcass", roomId: "room-living",
        roomName: "Living area before rename", specification: null, unit: "sq ft",
        quantity: 1.25, included: true, mainBasketId: "basket-joinery",
        mainBasketName: "Joinery", subBasketId: "sub-wardrobes", subBasketName: "Wardrobes",
        mainLineId: "line-carcass", mainLineName: "Wardrobe carcass", uomName: "sq ft"
      }, {
        source: "configuration", itemType: "temporary", catalogueId: "temporary-direct", roomId: "room-living",
        roomName: "Living area before rename", specification: null, unit: "each",
        quantity: 1, included: true, mainBasketId: "basket-joinery",
        mainBasketName: "Joinery", subBasketId: null, subBasketName: null,
        mainLineId: "temporary-direct", mainLineName: "Site protection", uomName: "each"
      }]
    };
    server.use(
      http.get("/api/v1/designer/design-plan-tasks", () => HttpResponse.json({ data: [configuredTask] })),
      http.get("/api/v1/estimates/estimate-1/design-uploads", () => HttpResponse.json({ data: extractedWorkspace("estimate-1") })),
      http.get("/api/v1/estimate-design-revisions/:revisionId/image", () => new HttpResponse(new Uint8Array([137, 80, 78, 71]), { headers: { "Content-Type": "image/png" } }))
    );
    const user = userEvent.setup();
    renderPage();
    const drawing = await screen.findByRole("article", { name: /drawing$/i });
    await user.click(within(drawing).getByRole("button", { name: /More actions/ }));
    await user.click(screen.getByRole("menuitem", { name: "Change estimate item" }));
    expect(await screen.findByRole("option", { name: "Wardrobe carcass · Joinery" })).toBeVisible();
    expect(screen.getByRole("option", { name: "Site protection · Joinery" })).toBeVisible();
    expect(screen.queryByRole("option", { name: /line-carcass/ })).not.toBeInTheDocument();
  });

  it("shows only the exact estimate selected from the dashboard project list", async () => {
    const workspaceRequests: string[] = [];
    const workflowRequests: string[] = [];
    server.use(
      http.get("/api/v1/designer/design-plan-tasks", () =>
        HttpResponse.json({ data: [assignedTask, secondTask] })
      ),
      http.get("/api/v1/projects/:projectId/design-workflow", ({ params }) => {
        workflowRequests.push(String(params.projectId));
        return HttpResponse.json({ data: uploadWorkflow(String(params.projectId)) });
      }),
      http.get("/api/v1/estimates/:estimateId/design-uploads", ({ request }) => {
        workspaceRequests.push(new URL(request.url).pathname);
        return HttpResponse.json({ data: emptyWorkspace() });
      })
    );

    renderPage("/designer/design-plans?estimate=estimate-2");

    expect(
      await screen.findByRole("heading", { name: "Coastal Apartment" })
    ).toBeVisible();
    await waitFor(() => expect(workspaceRequests).toEqual([
      "/api/v1/estimates/estimate-2/design-uploads"
    ]));
    expect(workflowRequests).toEqual(["project-2"]);
    expect(screen.getByText("Rhea Kapoor")).toBeVisible();
    expect(screen.getByText("Project ID: Lisno000084")).toBeVisible();
    expect(screen.queryByText("Aurora Villa")).not.toBeInTheDocument();
    expect(screen.queryByText("Priya Shah")).not.toBeInTheDocument();
    expect(screen.queryByText("Project ID: Lisno000031")).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Assigned projects" })).not.toBeInTheDocument();
    expect(screen.queryByText("Project queue")).not.toBeInTheDocument();
  });

  it.each([
    ["/designer/design-plans", "Select a project from your dashboard"],
    ["/designer/design-plans?estimate=unknown-estimate", "This project is unavailable. Return to your dashboard to choose an assigned project."],
    ["/designer/design-plans?estimate=", "This project is unavailable. Return to your dashboard to choose an assigned project."]
  ])("does not open or request a project without a matching selection at %s", async (route, message) => {
    server.use(http.get("/api/v1/designer/design-plan-tasks", () => HttpResponse.json({ data: [assignedTask, secondTask] })));
    const reads = vi.spyOn(apiClient, "get");

    renderPage(route);

    expect(await screen.findByText(message)).toBeVisible();
    expect(screen.getByRole("link", { name: "Back to dashboard" })).toHaveAttribute("href", "/designer");
    expect(screen.queryByRole("region", { name: "Selected project workspace" })).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Assigned projects" })).not.toBeInTheDocument();
    expect(screen.queryByText("Aurora Villa")).not.toBeInTheDocument();
    expect(screen.queryByText("Coastal Apartment")).not.toBeInTheDocument();
    expect(reads.mock.calls.map(([path]) => path)).toEqual(["/designer/design-plan-tasks"]);
  });

  it("removes an unavailable selected project after assignment refresh without opening the remaining assignment", async () => {
    let assignments = [assignedTask, secondTask];
    const workflowRequests: string[] = [];
    const workspaceRequests: string[] = [];
    server.use(
      http.get("/api/v1/designer/design-plan-tasks", () => HttpResponse.json({ data: assignments })),
      http.get("/api/v1/projects/:projectId/design-workflow", ({ params }) => {
        workflowRequests.push(String(params.projectId));
        return HttpResponse.json({ data: uploadWorkflow(String(params.projectId)) });
      }),
      http.get("/api/v1/estimates/:estimateId/design-uploads", ({ params }) => {
        workspaceRequests.push(String(params.estimateId));
        return HttpResponse.json({ data: emptyWorkspace() });
      })
    );
    const { queryClient } = renderPage("/designer/design-plans?estimate=estimate-2");
    await screen.findByLabelText("3D layout file");
    expect(screen.getByRole("heading", { name: "Coastal Apartment" })).toBeVisible();

    assignments = [assignedTask];
    await act(async () => { await queryClient.invalidateQueries({ queryKey: projectWorkflowKeys.designerPlans }); });

    expect(await screen.findByText("This project is unavailable. Return to your dashboard to choose an assigned project.")).toBeVisible();
    expect(screen.getByRole("link", { name: "Back to dashboard" })).toHaveAttribute("href", "/designer");
    expect(screen.queryByRole("region", { name: "Selected project workspace" })).not.toBeInTheDocument();
    expect(screen.queryByText("Coastal Apartment")).not.toBeInTheDocument();
    expect(screen.queryByText("Aurora Villa")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("3D layout file")).not.toBeInTheDocument();
    expect(screen.queryByRole("list", { name: "Project workflow stages" })).not.toBeInTheDocument();
    expect(workflowRequests).toEqual(["project-2"]);
    expect(workspaceRequests).toEqual(["estimate-2"]);
  });

  it("switches the active project and its header owner without mounting every extraction workspace", async () => {
    statusAccess.enabled = true;
    const statusRequests: string[] = [];
    const workspaceRequests: string[] = [];
    const workflowRequests: string[] = [];
    server.use(
      http.get("/api/v1/projects/:projectId/status", ({ params }) => {
        const projectId = String(params.projectId);
        statusRequests.push(projectId);
        return HttpResponse.json({ data: {
          projectId, projectName: projectId === "project-1" ? assignedTask.projectName : secondTask.projectName,
          projectStatus: "active", serverNow: "2026-11-24T09:00:00Z", state: "active", issue: null,
          currentStage: { key: "design_planning", label: "Design planning" },
          pendingActions: [{ id: `plan-${projectId}`, stageKey: "design_planning", stageLabel: "Design planning", action: "Prepare design", state: "pending", responsibleRole: "designer", people: [{ id: `owner-${projectId}`, name: projectId === "project-1" ? "Aurora Designer" : "Coastal Designer", role: "designer" }], scheduledAt: null, deadlineAt: null, blocker: null }]
        } });
      }),
      http.get("/api/v1/projects/:projectId/design-workflow", ({ params }) => {
        const projectId = String(params.projectId);
        workflowRequests.push(projectId);
        return HttpResponse.json({ data: uploadWorkflow(projectId) });
      }),
      http.get("/api/v1/designer/design-plan-tasks", () =>
        HttpResponse.json({ data: [assignedTask, secondTask] })
      ),
      http.get("/api/v1/estimates/:estimateId/design-uploads", ({ params, request }) => {
        workspaceRequests.push(new URL(request.url).pathname);
        return HttpResponse.json({
          data: params.estimateId === "estimate-2"
            ? extractedWorkspace("estimate-2", "Coastal Lighting Plan")
            : emptyWorkspace()
        });
      }),
      http.get("/api/v1/estimate-design-revisions/:revisionId/image", () =>
        new HttpResponse(new Uint8Array([137, 80, 78, 71]), {
          headers: { "Content-Type": "image/png" }
        })
      )
    );
    const { navigate } = renderPage();
    await screen.findByRole("heading", { name: "Upload design" });
    await waitFor(() => expect(workspaceRequests).toEqual(["/api/v1/estimates/estimate-1/design-uploads"]));
    const chip = await screen.findByRole("button", { name: "Project status for Aurora Villa" });
    expect(chip).toHaveTextContent("Aurora Designer");
    expect(chip.closest(".designer-plan-project__heading")).toContainElement(screen.getByRole("heading", { name: "Aurora Villa" }));
    expect(screen.getAllByRole("button", { name: /Project status for/ })).toHaveLength(1);
    expect(statusRequests).toEqual(["project-1"]);

    await act(async () => navigate("/designer/design-plans?estimate=estimate-2"));

    await waitFor(() => expect(workspaceRequests).toEqual([
      "/api/v1/estimates/estimate-1/design-uploads",
      "/api/v1/estimates/estimate-2/design-uploads"
    ]));
    expect(
      within(screen.getByRole("region", { name: "Selected project workspace" }))
        .getByRole("heading", { name: "Coastal Apartment" })
    ).toBeVisible();
    expect(await screen.findByText("Coastal Lighting Plan")).toBeVisible();
    expect(await screen.findByRole("button", { name: "Designer Uploading Space planning with Tentative look and Feel — In progress" })).toBeVisible();
    expect(workflowRequests).toEqual(["project-1", "project-2"]);
    const secondChip = await screen.findByRole("button", { name: "Project status for Coastal Apartment" });
    expect(secondChip).toHaveTextContent("Coastal Designer");
    expect(screen.queryByText(/Aurora Designer/)).not.toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /Project status for/ })).toHaveLength(1);
    expect(statusRequests).toEqual(["project-1", "project-2"]);
    secondChip.focus();
    await userEvent.keyboard("{Enter}");
    const statusDrawer = await screen.findByRole("dialog", { name: "Project status" });
    expect(within(statusDrawer).getByRole("heading", { name: "Design planning" })).toBeVisible();
    expect(within(statusDrawer).getByText("Prepare design")).toBeVisible();
  });

  it.each(["empty", "denied", "unlinked", "tasks_denied"] as const)("does not disclose a project-owner chip for %s selected-project evidence", async state => {
    statusAccess.enabled = true;
    const statusReads: string[] = [];
    server.use(
      http.get("/api/v1/designer/design-plan-tasks", () => state === "tasks_denied"
        ? HttpResponse.json({ error: { code: "FORBIDDEN", message: "Unavailable" } }, { status: 403 })
        : HttpResponse.json({ data: state === "empty" ? [] : [{ ...assignedTask, projectId: state === "unlinked" ? "" : assignedTask.projectId }] })),
      http.get("/api/v1/estimates/:estimateId/design-uploads", () => HttpResponse.json({ data: emptyWorkspace() })),
      http.get("/api/v1/projects/:projectId/status", ({ params }) => {
        statusReads.push(String(params.projectId));
        return HttpResponse.json({ error: { code: "FORBIDDEN", message: "Unavailable" } }, { status: 403 });
      })
    );
    renderPage(state === "empty" ? "/designer/design-plans" : undefined);
    if (state === "empty") await screen.findByText("No approved estimates are assigned to you for design planning.");
    else if (state === "tasks_denied") await screen.findByText("We couldn't load your design-plan tasks.");
    else await screen.findByRole("heading", { name: "Aurora Villa" });
    if (state === "denied") await waitFor(() => expect(statusReads).toEqual(["project-1"]));
    else expect(statusReads).toEqual([]);
    expect(screen.queryByRole("button", { name: /Project status/ })).not.toBeInTheDocument();
  });

  it("opens the render upload after layout review without advertising final approval", async () => {
    const workflow = uploadWorkflow();
    const stage = workflow.projectStages![5]!.operational!;
    stage.spacePlanning!.reviewStatus = "awaiting_designer_renders";
    let draftOpened = false;
    server.use(
      http.get("/api/v1/projects/project-1/design-workflow", () => HttpResponse.json({ data: workflow })),
      http.get("/api/v1/designer/design-plan-tasks", () => HttpResponse.json({
        data: [{ ...assignedTask, status: draftOpened ? "in_progress" : "approved", designPlanVersion: 2 }]
      })),
      http.get("/api/v1/estimates/estimate-1/design-uploads", () => HttpResponse.json({ data: emptyWorkspace() })),
      http.post("/api/v1/estimates/estimate-1/design-renders/start", async ({ request }) => {
        expect(await request.json()).toEqual({ expectedDesignPlanVersion: 2 });
        draftOpened = true;
        stage.spacePlanning!.reviewStatus = "draft_renders";
        return HttpResponse.json({ data: { designPlanVersion: 2 } });
      })
    );
    renderPage();
    expect(await screen.findByRole("heading", { name: "Create and submit renders" })).toBeVisible();
    expect(screen.queryByText(/Client design approval recorded/)).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Designer sign-off" })).not.toBeInTheDocument();
    const start = screen.getByRole("button", { name: "Start render upload" });
    await waitFor(() => expect(start).toBeEnabled());
    await userEvent.setup().click(start);
    expect(await screen.findByRole("heading", { name: "Upload renders" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Start render upload" })).not.toBeInTheDocument();
  });

  it("keeps submitted extracted images visible and read-only", async () => {
    const readyTask: DesignPlanTask = {
      ...assignedTask,
      status: "ready_for_client",
      designPlanVersion: 1
    };
    const workflow = uploadWorkflow();
    const submittedStage = workflow.projectStages![5]!;
    submittedStage.status = "completed";
    submittedStage.operational!.status = "completed";
    Object.assign(submittedStage.operational!.spacePlanning!, {
      designPlanVersion: 1, reviewRoundId: "round-1", completedAt: "2026-12-03T11:00:00Z",
      reviewStatus: "awaiting_client_render_approval", totalImages: 1
    });
    server.use(
      http.get("/api/v1/projects/project-1/design-workflow", () => HttpResponse.json({ data: workflow })),
      http.get("/api/v1/designer/design-plan-tasks", () =>
        HttpResponse.json({ data: [readyTask] })
      ),
      http.get("/api/v1/estimates/estimate-1/design-uploads", () =>
        HttpResponse.json({ data: extractedWorkspace("estimate-1") })
      ),
      http.get("/api/v1/estimate-design-revisions/revision-estimate-1/image", () =>
        new HttpResponse(new Uint8Array([137, 80, 78, 71]), {
          headers: { "Content-Type": "image/png" }
        })
      )
    );

    renderPage();

    expect(await screen.findByText(/Submitted to the Client/)).toBeVisible();
    expect(within(screen.getByRole("region", { name: "Selected project workspace" }))
      .getByText("Awaiting Client render review", { selector: "dd" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Complete space planning" })).not.toBeInTheDocument();
    expect(
      await screen.findByRole("heading", { name: "Extracted images" })
    ).toBeVisible();
    expect(screen.getByRole("link", { name: "Back to dashboard" })).toBeVisible();
    expect(screen.queryByRole("link", { name: "View extracted images" }))
      .not.toBeInTheDocument();
    expect(screen.queryByLabelText("3D layout file")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Submit drawings to client" }))
      .not.toBeInTheDocument();
    expect(screen.getByText(/submitted design and extracted images are read-only/)).toBeVisible();
    expect(screen.getByRole("heading", { name: "Design review" })).toBeVisible();
    expect(within(screen.getByRole("region", { name: "Design review" })).getByText(/Design version/)).toHaveTextContent("v1");
  });

  it.each(["approved", "in_progress"] as const)("retains the %s design gallery after Space planning has completed", async (status) => {
    const workflow = uploadWorkflow();
    workflow.projectStages![5]!.status = "completed";
    workflow.projectStages![5]!.operational!.status = "completed";
    workflow.projectStages![5]!.operational!.timing.state = "completed";
    server.use(
      http.get("/api/v1/designer/design-plan-tasks", () => HttpResponse.json({ data: [{ ...assignedTask, status, designPlanVersion: 7 }] })),
      http.get("/api/v1/projects/project-1/design-workflow", () => HttpResponse.json({ data: workflow })),
      http.get("/api/v1/estimates/estimate-1/design-uploads", () => HttpResponse.json({ data: extractedWorkspace("estimate-1") })),
      http.get("/api/v1/estimate-design-revisions/:revisionId/image", () => new HttpResponse(new Uint8Array([137, 80, 78, 71]), { headers: { "Content-Type": "image/png" } }))
    );
    renderPage();
    const gallery = await screen.findByRole("region", { name: status === "approved" ? "Reviewed design" : "Design review" });
    expect(await within(gallery).findByRole("article", { name: "Living Room Electrical Plan drawing" })).toBeVisible();
    expect(within(gallery).getByText(/Design version/)).toHaveTextContent("v7");
    expect(screen.getAllByText(/Design version/)).toHaveLength(1);
    expect(screen.queryByRole("heading", { name: "Upload design" })).not.toBeInTheDocument();
    expect(screen.queryByLabelText("3D layout file")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Submit drawings to client" })).not.toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole("button", { name: /More actions/ }));
    expect(screen.queryByRole("menuitem", { name: "Change estimate item" })).not.toBeInTheDocument();
    expect(screen.queryByRole("menuitem", { name: /Replace|Edit|Verify|Correct/ })).not.toBeInTheDocument();
    expect(within(screen.getByRole("region", { name: "Aurora Villa" })).queryByText(/v7/)).not.toBeInTheDocument();
  });

  it("deletes a pending upload and refreshes the workspace and selected-project status for another upload", async () => {
    let deleted = false;
    const deleteRequests: string[] = [];
    let workspaceReads = 0;
    let taskReads = 0;
    server.use(
      http.get("/api/v1/designer/design-plan-tasks", () => {
        taskReads += 1;
        return HttpResponse.json({
          data: [{ ...assignedTask, status: deleted ? "assigned" : "ready_for_client", designPlanVersion: 1 }]
        });
      }),
      http.get("/api/v1/estimates/estimate-1/design-uploads", () => {
        workspaceReads += 1;
        const workspace = extractedWorkspace("estimate-1");
        workspace.uploads[0]!.canDelete = true;
        return HttpResponse.json({ data: deleted ? emptyWorkspace() : workspace });
      }),
      http.get("/api/v1/estimate-design-revisions/revision-estimate-1/image", () =>
        new HttpResponse(new Uint8Array([137, 80, 78, 71]), {
          headers: { "Content-Type": "image/png" }
        })
      ),
      http.delete("/api/v1/estimate-design-uploads/:uploadId", ({ params }) => {
        deleteRequests.push(String(params.uploadId));
        deleted = true;
        return HttpResponse.json({ data: { id: params.uploadId, deleted: true } });
      })
    );
    const user = userEvent.setup();
    renderPage();

    expect(await screen.findByText(/You can delete your unapproved uploads/)).toBeVisible();
    expect(screen.queryByLabelText("3D layout file")).not.toBeInTheDocument();
    await user.click(await screen.findByRole("button", { name: "Delete upload client-design.pdf" }));
    const dialog = screen.getByRole("alertdialog", { name: "Delete design upload?" });
    await user.click(within(dialog).getByRole("button", { name: "Delete upload" }));

    expect(await screen.findByLabelText("3D layout file")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText("client-design.pdf")).not.toBeInTheDocument());
    expect(screen.queryByRole("heading", { name: "Extracted images" })).not.toBeInTheDocument();
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(screen.getByText("Design upload deleted.")).toBeVisible();
    expect(within(screen.getByRole("region", { name: "Aurora Villa" })).getByText("Assigned")).toBeVisible();
    expect(taskReads).toBeGreaterThanOrEqual(2);
    expect(workspaceReads).toBeGreaterThanOrEqual(2);
    expect(deleteRequests).toEqual(["upload-estimate-1"]);
  });
});

describe("Collaborative design estimate workflow", () => {
  it("permits design uploads after pre-approval before payment and links the assigned post-estimate", async () => {
    const workflow = uploadWorkflow("project-1");
    workflow.initialPayment = { ...workflow.initialPayment!, workflowVersion: 2, designStartedAt: "2026-10-13T10:00:00Z", confirmedAt: null, canConfirm: false, status: "awaiting_estimate_approval" };
    server.use(
      http.get("/api/v1/designer/design-plan-tasks", () => HttpResponse.json({ data: [{ ...assignedTask, leadId: "lead-one", estimationWorkflowVersion: 2 }] })),
      http.get("/api/v1/projects/project-1/design-workflow", () => HttpResponse.json({ data: workflow })),
      http.get("/api/v1/estimates/estimate-1/design-uploads", () => HttpResponse.json({ data: emptyWorkspace() }))
    );
    renderPage();
    expect(await screen.findByRole("link", { name: "Review and edit post-estimate" })).toHaveAttribute("href", "/estimator-sales/leads/lead-one/estimate");
    expect(await screen.findByRole("heading", { name: "Upload design" })).toBeVisible();
    expect(screen.getByText(/Design starts after pre-estimate approval/)).toBeVisible();
  });

  it("requires explicit scope reconciliation using exact design and scope versions", async () => {
    const post = vi.fn(async ({ request }: { request: Request }) => {
      expect(await request.json()).toEqual({ expectedDesignPlanVersion: 3, expectedScopeRevision: 5 });
      return HttpResponse.json({ data: { designPlanVersion: 4, designScopeRevision: 5 } });
    });
    server.use(
      http.get("/api/v1/designer/design-plan-tasks", () => HttpResponse.json({ data: [{ ...assignedTask, status: "approved", designPlanVersion: 3, leadId: "lead-one", estimationWorkflowVersion: 2, scopeReconciliation: { required: true, designScopeRevision: 5, approvedDesignScopeRevision: 4 } }] })),
      http.get("/api/v1/estimates/estimate-1/design-uploads", () => HttpResponse.json({ data: emptyWorkspace() })),
      http.post("/api/v1/projects/project-1/design-plan/reconcile-scope", post)
    );
    renderPage(); const user = userEvent.setup(); await user.click(await screen.findByRole("button", { name: "Reconcile design scope" }));
    expect(screen.getByRole("button", { name: "Cancel" })).toHaveFocus(); expect(post).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Reopen design review" }));
    await waitFor(() => expect(post).toHaveBeenCalledOnce());
  });
});
