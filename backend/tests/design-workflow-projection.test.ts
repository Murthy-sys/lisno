import express from "express";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { createProjectDesignWorkflow } from "../src/domain/design-workflow.js";
import { emptyDesignWorkflowState, type DesignWorkflowState } from "../src/domain/design-workflow-state.js";
import { sha256Hex } from "../src/domain/estimate-client-review.js";
import { runWithHumanOperation } from "../src/domain/operation-context.js";
import type { WorkflowEstimateRoomContext } from "../src/domain/workflow-estimate-items.js";
import { errorHandler } from "../src/middleware/errors.js";
import { createMemoryRepository } from "../src/repositories/memory.js";
import { RepositoryConflictError } from "../src/repositories/types.js";
import { demoSeedData } from "../src/seed/data.js";
import { createProjectsRouter } from "../src/routes/projects.js";
import { createAuditService } from "../src/services/audit.service.js";
import type { AuthService, PublicUser } from "../src/services/auth.service.js";
import { createProjectService } from "../src/services/project.service.js";

const NOW = new Date("2026-07-15T12:00:00.000Z");
const OPERATION = "GET /projects/:projectId/design-workflow" as const;
function setup(withQuotationWorkflow = false) {
  const seed = structuredClone(demoSeedData);
  const project = seed.projects.find((item) => item.id === "project-aurora-villa")!;
  const baseUser = seed.users[0]!;
  seed.users.push({ ...baseUser, id: "workflow-client", role: "client", name: "Client", active: true });
  seed.users.push({ ...baseUser, id: "workflow-unrelated-client", role: "client", active: true });
  seed.users.push({ ...baseUser, id: "workflow-admin", role: "admin", active: true });
  seed.users.push({ ...baseUser, id: "workflow-revoked-admin", role: "admin", active: true });
  project.clientId = "workflow-client";
  if (withQuotationWorkflow) {
    project.estimationWorkflowVersion = 3;
    project.primaryDesignerId = "user-designer-ananya";
    project.designWorkflowStages = createProjectDesignWorkflow(project.id);
  }
  seed.projectAccessGrants.push({
    id: "workflow-grant", projectId: project.id, userId: "workflow-admin", module: "projects", source: "admin_initiator", accessRequestId: null,
    grantedById: baseUser.id, active: true, grantedAt: NOW.toISOString(), revokedAt: null, revokedById: null, revocationReason: null, version: 1,
    createdAt: NOW.toISOString(), updatedAt: NOW.toISOString()
  });
  const stage = seed.stages.find((item) => item.id === "stage-ground-plan")!;
  seed.stages.push({ ...stage, id: "empty-workflow-stage", name: "Saved empty stage", order: 99 });
  const task = seed.tasks.find((item) => item.stageId === stage.id)!;
  task.description = "Internal private design note";
  const repository = createMemoryRepository(seed);
  const service = createProjectService(repository, createAuditService(repository), () => NOW);
  const actor = (id: string): PublicUser => {
    const user = seed.users.find((item) => item.id === id)!;
    return { id, role: user.role, name: user.name, email: user.email };
  };
  const app = express();
  app.use(createProjectsRouter({ authenticate: async (id: string) => actor(id) } as unknown as AuthService, service));
  app.use(errorHandler);
  return { seed, project, stage, task, repository, service, actor, app };
}

function setupFurnitureReview({ hasFurniture = true, approved = true }: { hasFurniture?: boolean; approved?: boolean } = {}) {
  const harness = setup(true);
  const { project, repository } = harness;
  const at = NOW.toISOString();
  const stageId = project.designWorkflowStages!.find(stage => stage.type === "existing_furniture_dimensions")!.id;
  const roomSource: WorkflowEstimateRoomContext = {
    estimateId: "review-estimate", estimateVersion: 4,
    rooms: [
      { id: "living", name: "Living room", estimateDimensions: { lengthFt: 12, widthFt: 10 }, estimateItems: [] },
      { id: "study", name: "Study", estimateItems: [] }
    ]
  };
  const roomIds = hasFurniture ? ["study"] : [];
  const responseId = "furniture-response";
  const items = [{ id: "desk", name: "Existing desk", unit: "cm", length: 100, width: 60 }];
  const state: DesignWorkflowState = {
    ...emptyDesignWorkflowState(project.id),
    version: 7,
    stages: {
      internal_kickoff: { completedAt: at },
      client_kickoff: { completedAt: at },
      key_collection: { handedOverAt: at, receivedAt: at },
      site_measurement: { completedAt: at },
      existing_furniture_dimensions: {
        acceptedAt: at, completedAt: at, noExistingFurniture: !hasFurniture,
        scopeEstimateId: roomSource.estimateId, scopeEstimateVersion: 3,
        scopeRoomFingerprints: Object.fromEntries(roomSource.rooms.map(room => [
          room.id, sha256Hex(JSON.stringify({ name: room.name, dimensions: room.estimateDimensions ?? null }))
        ])),
        rooms: roomSource.rooms.map(room => ({
          id: room.id, name: room.name, required: roomIds.includes(room.id), uploadedAt: roomIds.includes(room.id) ? at : null, proceed: false,
          ...(roomIds.includes(room.id) ? { dimensions: {
            submissionEventId: "furniture-measurement", revision: 1, status: "approved" as const, items,
            submittedAt: at, reviewedAt: at, clientConfirmedAt: at, provenance: "client_self" as const, submittedById: project.clientId!
          } } : {})
        })),
        clientFurnitureRequest: {
          hasFurniture, needsAssistance: hasFurniture ? false : null, roomIds, assistanceFeePaise: null,
          respondedById: project.clientId!, respondedAt: at, responseEventId: responseId
        }
      }
    },
    history: [{
      id: responseId, idempotencyKey: responseId, requestHash: sha256Hex(responseId), stageId, action: "furniture_choice",
      actorId: project.clientId!, actorName: "Client", actorRole: "client", onBehalfOfClient: false,
      at, note: "", proof: null, data: { hasFurniture, needsAssistance: false, roomIds, assistanceFeePaise: null }
    }]
  };
  if (hasFurniture) {
    state.history.push({
      ...state.history[0]!, id: "furniture-measurement", idempotencyKey: "furniture-measurement", action: "furniture_upload",
      data: { rooms: [{ roomId: "study", items }], responseEventId: responseId, provenance: "client_self", confirmed: true }
    });
  }
  vi.spyOn(repository, "findDesignWorkflowState").mockImplementation(async () => structuredClone(state));
  const readRooms = vi.spyOn(repository, "findDesignWorkflowRoomContext").mockResolvedValue(roomSource);
  const readApproval = vi.spyOn(repository, "findProjectEstimationContext").mockResolvedValue({
    estimateId: roomSource.estimateId, workflowVersion: 3, preApprovedAt: at, quotationApprovedAt: approved ? at : null,
    designStartedAt: at, designApproval: null, quotationLocked: approved, designScopeRevision: roomSource.estimateVersion,
    approvedDesignScopeRevision: null, finalApproval: null, currentQuotationApproved: approved,
    currentQuotationApproval: approved ? {
      kind: "designer_revision", reviewRoundId: "current-approval", estimateVersion: 5,
      approvedAt: at, requirementsVersion: 0, pricedRevision: 2, designScopeRevision: roomSource.estimateVersion
    } : null
  });
  const stageFor = async (actorId: string) => {
    const view = await runWithHumanOperation(OPERATION, () => harness.service.designWorkflow(harness.actor(actorId), project.id));
    return view.projectStages!.find(stage => stage.id === stageId)!.operational!;
  };
  return { ...harness, roomSource, readRooms, readApproval, stageFor, state };
}

describe("saved Design workflow projection", () => {
  it("preserves every saved stage, order and dependency, with deadlines from unfinished tasks", async () => {
    const { service, actor, project, seed, repository } = setup();
    const before = await repository.getProjectHierarchy(project.id);
    const view = await runWithHumanOperation(OPERATION, () => service.designWorkflow(actor("user-designer-ananya"), project.id));
    expect(view.serverNow).toBe(NOW.toISOString());
    expect(view.projectId).toBe(project.id);
    const stages = view.floors.flatMap((floor) => floor.stages);
    expect(stages).toHaveLength(seed.stages.filter((stage) => stage.projectId === project.id).length);
    for (const floor of view.floors) {
      expect(floor.stages.map((stage) => stage.order)).toEqual(floor.stages.map((stage) => stage.order).sort((a, b) => a - b));
      for (const stage of floor.stages) {
        const saved = seed.stages.find((item) => item.id === stage.id)!;
        expect(stage.name).toBe(saved.name);
        expect(stage.dependencyStageIds).toEqual(saved.dependencyStageIds);
        const deadline = stage.tasks.filter((task) => task.status !== "completed")
          .sort((a, b) => Date.parse(a.currentDeadlineAt) - Date.parse(b.currentDeadlineAt) || a.id.localeCompare(b.id))[0];
        expect(stage.deadlineAt).toBe(deadline?.currentDeadlineAt ?? null);
        expect(stage.deadlineTaskId).toBe(deadline?.id ?? null);
      }
    }
    expect(stages.find((stage) => stage.id === "empty-workflow-stage")).toMatchObject({ status: null, progress: null, deadlineAt: null, tasks: [] });
    expect(await repository.getProjectHierarchy(project.id)).toEqual(before);
  });

  it("sanitizes Client projection without contacts, internal notes or user credentials", async () => {
    const { app, project } = setup();
    const result = await request(app).get(`/projects/${project.id}/design-workflow`).set("Authorization", "Bearer workflow-client").expect(200);
    expect(result.headers["cache-control"]).toBe("private, no-store");
    expect(Object.keys(result.body.data)).toEqual(["projectId", "projectName", "serverNow", "executionChoice", "designerHandoff", "estimateApprovalStatus", "floors"]);
    expect(result.body.data.executionChoice).toMatchObject({ status: "unavailable", canSelect: false, selection: null });
    expect(result.body.data.designerHandoff).not.toHaveProperty("pendingRequest");
    expect(["approved", "awaiting_approval", "source_issue"]).toContain(result.body.data.estimateApprovalStatus);
    const tasks = result.body.data.floors.flatMap((floor: any) => floor.stages.flatMap((stage: any) => stage.tasks));
    expect(tasks.length).toBeGreaterThan(0);
    expect(tasks.every((task: any) => task.description === "")).toBe(true);
    expect(JSON.stringify(result.body)).not.toMatch(/Internal private|clientEmail|clientMobile|passwordHash|ownerId/);
  });

  it.each(["workflow-unrelated-client", "workflow-revoked-admin"])("does not disclose another project's workflow to %s", async (id) => {
    const { app, project } = setup();
    const denied = await request(app).get(`/projects/${project.id}/design-workflow`).set("Authorization", `Bearer ${id}`).expect(404);
    const absent = await request(app).get("/projects/missing/design-workflow").set("Authorization", `Bearer ${id}`).expect(404);
    expect(denied.body).toEqual(absent.body);
  });

  it("rejects a forged Super Admin identity before reading project data", async () => {
    const { service, actor, project } = setup();
    await expect(runWithHumanOperation(OPERATION, () => service.designWorkflow({ ...actor("workflow-client"), role: "super_admin" }, project.id))).rejects.toMatchObject({ status: 404 });
  });

  it("allows only the active Sales Manager project grant and canonical Super Admin read", async () => {
    const { app, project, seed } = setup();
    await request(app).get(`/projects/${project.id}/design-workflow`).set("Authorization", "Bearer workflow-admin").expect(200);
    const superAdmin = seed.users.find((user) => user.role === "super_admin")!;
    await request(app).get(`/projects/${project.id}/design-workflow`).set("Authorization", `Bearer ${superAdmin.id}`).expect(200);
  });
});

describe("existing furniture review projection", () => {
  it("shows the Client's review action and gives the Designer the same status without that action", async () => {
    const { stageFor } = setupFurnitureReview();
    const client = await stageFor("workflow-client");
    expect(client.furnitureReview).toMatchObject({
      status: "confirm_saved", approvedScopeRevision: 4, affectedRoomIds: []
    });
    expect(client.availableActions).toContainEqual(expect.objectContaining({ id: "furniture_scope_review", actor: "client" }));
    const designer = await stageFor("user-designer-ananya");
    expect(designer.furnitureReview).toMatchObject(client.furnitureReview);
    expect(designer.availableActions).not.toContainEqual(expect.objectContaining({ id: "furniture_scope_review" }));
    const representative = await stageFor("workflow-admin");
    expect(representative.availableActions).not.toContainEqual(expect.objectContaining({ id: "furniture_scope_review" }));
  });

  it("identifies the added, removed, and resized rooms that require a Client update", async () => {
    const { stageFor, roomSource } = setupFurnitureReview();
    roomSource.rooms[0]!.estimateDimensions = { lengthFt: 14, widthFt: 10 };
    roomSource.rooms.pop();
    roomSource.rooms.push({ id: "hall", name: "Hall", estimateItems: [] });
    const stage = await stageFor("workflow-client");
    expect(stage.furnitureReview).toMatchObject({
      status: "update_details",
      affectedRoomIds: expect.arrayContaining(["living", "study", "hall"])
    });
    expect(stage.availableActions).toContainEqual(expect.objectContaining({ id: "furniture_scope_review", actor: "client" }));
  });

  it("does not ask for review when a verified no-furniture confirmation still applies", async () => {
    const { stageFor } = setupFurnitureReview({ hasFurniture: false });
    const stage = await stageFor("workflow-client");
    expect(stage.furnitureReview).toBeUndefined();
    expect(stage.availableActions).not.toContainEqual(expect.objectContaining({ id: "furniture_scope_review" }));
  });

  it("does not offer review against a quotation awaiting Client approval", async () => {
    const { stageFor } = setupFurnitureReview({ approved: false });
    const stage = await stageFor("workflow-client");
    expect(stage.availableActions).not.toContainEqual(expect.objectContaining({ id: "furniture_scope_review" }));
  });

  it.each(["room", "approval"] as const)("shows an ambiguous %s source without offering a confirmation action", async (source) => {
    const { stageFor, readRooms, readApproval } = setupFurnitureReview();
    const readSource = source === "room" ? readRooms : readApproval;
    readSource.mockRejectedValue(new RepositoryConflictError("Ambiguous project source."));
    const stage = await stageFor("workflow-client");
    expect(stage.furnitureReview).toMatchObject({ status: "source_issue" });
    expect(stage.availableActions).not.toContainEqual(expect.objectContaining({ id: "furniture_scope_review" }));
  });
});
