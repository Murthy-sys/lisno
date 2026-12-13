import { describe, expect, it } from "vitest";
import { createProjectDesignWorkflow } from "../src/domain/design-workflow.js";
import { createMemoryRepository } from "../src/repositories/memory.js";
import { demoSeedData } from "../src/seed/data.js";
import { createAuditService } from "../src/services/audit.service.js";
import { createProjectService } from "../src/services/project.service.js";

const at = (day: number) => new Date(Date.UTC(2026, 8, day, 10)).toISOString();

function fixture(approved: number | null, assigned: number | null, reassigned = false) {
  const seed = structuredClone(demoSeedData);
  const project = seed.projects.find(row => row.id === "project-aurora-villa")!;
  const designer = seed.users.find(user => user.role === "designer")!;
  project.designWorkflowStages = createProjectDesignWorkflow(project.id);
  project.assignedDesignerIds = [designer.id];
  project.primaryDesignerId = designer.id;
  project.clientId = seed.users.find(user => user.role === "client")!.id;
  seed.estimateSummaries = approved ? [{
    id: "kickoff-estimate", leadId: "kickoff-lead", projectId: project.id, version: 4, status: "client_approved",
    subtotal: 1000, gst: 0, total: 1000, clientDecisionAt: at(approved), clientDecisionSource: "client_portal",
    approvedBaseline: null, clientReview: null, assignedAdminId: designer.id, createdAt: at(1), updatedAt: at(4),
    designPlanDesignerId: assigned ? designer.id : null, designPlanAssignedAt: assigned ? at(assigned) : null, rooms: []
  }] : [];
  if (assigned === null) seed.designerAssignmentEvidence = [{
    projectId: project.id, pendingRequests: [{ id: "proposal", designerId: designer.id, version: 1, createdAt: at(1) }], acceptedRequest: null
  }];
  if (reassigned) {
    const record = (day: number, id: string, old: string | null, projectId = project.id) => ({
      id: "assignment-" + day, action: "design_plan_designer_assigned", entityType: "estimate", entityId: "kickoff-estimate",
      occurredAt: at(day), createdAt: at(day), actorId: designer.id, reason: null,
      newValues: { designerId: id, projectId }, oldValues: { designerId: old }
    });
    seed.auditEvents.push(record(1, "old", null, "another-project"), record(3, "old", null), record(4, designer.id, "old"));
  }
  const repository = createMemoryRepository(seed);
  const service = createProjectService(repository, createAuditService(repository), () => new Date(at(5)));
  return async () => (await service.designWorkflow(designer, project.id)).projectStages!.map(stage => stage.operational!);
}

describe("Designer kickoff source", () => {
  it.each([[2, 3], [3, 2], [3, 3]])("starts after approval day %i and direct assignment day %i without payment or acceptance", async (approval, assignment) => {
    const read = fixture(approval, assignment);
    const [kickoff, client] = await read();
    expect(kickoff!.timing).toMatchObject({ state: "paused", startsAt: at(3), originalTargetAt: "2026-09-07T21:00:00.000Z",
      remainingMs: 26.5 * 3_600_000, nextTransitionAt: "2026-09-06T18:30:00.000Z" });
    expect(client!.timing).toMatchObject({ state: "waiting", startsAt: null });
    expect((await read())[0]!.timing).toEqual(kickoff!.timing);
  });
  it("retains the original qualifying assignment across replacement", async () => {
    const [kickoff] = await fixture(2, 4, true)();
    expect(kickoff!.timing.startsAt).toBe(at(3));
  });
  it.each([[null, 2], [2, null], [2, 6]])("waits for missing approval, pending requests or future assignment", async (approval, assignment) => {
    const [kickoff] = await fixture(approval, assignment)();
    expect(kickoff!.timing).toMatchObject({ state: "waiting", startsAt: null, targetAt: null });
  });
});
