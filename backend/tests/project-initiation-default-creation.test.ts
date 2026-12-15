import { describe, expect, it, vi } from "vitest";
import { createHash } from "node:crypto";
import { createMemoryRepository } from "../src/repositories/memory.js";
import { demoSeedData } from "../src/seed/data.js";
import { createAdminProjectService } from "../src/services/admin-project.service.js";
import { createAuditService } from "../src/services/audit.service.js";
import { createProjectService } from "../src/services/project.service.js";
import { defaultProjectManagerId, withProjectInitiationDefault } from "./helpers/project-initiation-defaults.js";

const now = new Date("2026-11-15T10:00:00.000Z");
const base = {
  clientName: "Default test client", clientEmail: "default-client@example.test", clientMobile: "9000000000",
  projectName: "First project", propertyType: "Apartment", nextActionAt: "2026-11-20T10:00:00.000Z"
};

function setup(state: "ready" | "unconfigured" | "inactive" = "ready") {
  const seed = state === "unconfigured" ? structuredClone(demoSeedData) : withProjectInitiationDefault(demoSeedData);
  if (state === "inactive") seed.users.find(user => user.id === defaultProjectManagerId)!.active = false;
  seed.projects = [];
  seed.leads = [];
  seed.projectAccessGrants = [];
  seed.auditEvents = [];
  const repository = createMemoryRepository(seed);
  const audit = createAuditService(repository);
  const actor = seed.users.find(user => user.id === "user-estimator-sales")!;
  const service = createAdminProjectService(repository, audit, () => now);
  return { repository, audit, actor, service, seed };
}

describe("Default Project Manager at project creation", () => {
  it("creates a Sales-owned lead with the configured Project Manager and no Sales Manager grant", async () => {
    const { repository, service, actor } = setup();
    const result = await service.initiate(actor, { ...base, projectManagerDefaultVersion: 1 });
    await expect(repository.findProjectById(result.id)).resolves.toMatchObject({
      assignedEstimatorId: actor.id, programManagerId: defaultProjectManagerId, managerId: null
    });
    await expect(repository.findLeadById(result.lead!.id)).resolves.toMatchObject({ ownerId: actor.id });
    for (const id of [defaultProjectManagerId, "user-admin", actor.id]) {
      await expect(repository.listActiveProjectAccessGrants(id, "projects")).resolves.toEqual([]);
    }
    const events = await repository.pageAuditEvents({}, { limit: 20, offset: 0 });
    expect(events.items.map(event => event.action).sort()).toEqual(["lead_created", "project_created"]);
    expect(events.items).toContainEqual(expect.objectContaining({
      actorId: actor.id, action: "project_created",
      newValues: expect.objectContaining({ programManagerId: defaultProjectManagerId, projectManagerDefaultVersion: 1 })
    }));
  });

  it("uses a replacement only for future projects and replays the original request", async () => {
    const { repository, service, actor } = setup();
    const firstInput = { ...base, initiationKey: "default-first-intent", projectManagerDefaultVersion: 1 };
    const first = await service.initiate(actor, firstInput);
    const secondManager = await repository.createUser({ name: "Second Manager", email: "second-pm@example.test", role: "site_manager", passwordHash: "unused", active: true });
    await repository.runInTransaction(async transaction => {
      await transaction.coordinateAuthorizationMutation();
      await transaction.saveProjectInitiationDefaults({ projectManagerId: secondManager.id, version: 2, updatedById: "user-super-admin", updatedAt: now.toISOString() }, 1);
    });
    const second = await service.initiate(actor, { ...base, projectName: "Second project", initiationKey: "default-second-intent", projectManagerDefaultVersion: 2 });
    expect((await repository.findProjectById(first.id))?.programManagerId).toBe(defaultProjectManagerId);
    expect((await repository.findProjectById(second.id))?.programManagerId).toBe(secondManager.id);
    await repository.runInTransaction(async transaction => {
      await transaction.coordinateAuthorizationMutation();
      await transaction.updateUser(secondManager.id, secondManager.version, { active: false, updatedAt: now.toISOString() });
    });
    await expect(service.initiate(actor, firstInput)).resolves.toMatchObject({ id: first.id });
    expect((await repository.pageAllLeads({}, { limit: 20, offset: 0 })).total).toBe(2);
  });

  it.each([
    ["admin", "unconfigured", 0], ["admin", "inactive", 1],
    ["sales", "unconfigured", 0], ["sales", "inactive", 1]
  ] as const)("creates an unassigned %s project when the default is %s", async (role, state, version) => {
    const { repository, actor, service } = setup(state);
    const initiator = role === "admin" ? await repository.createUser({
      name: "Sales Manager", email: "sales-manager@example.test", role: "admin", passwordHash: "unused", active: true
    }) : actor;
    const result = await service.initiate(initiator, { ...base, estimatorId: actor.id, projectManagerDefaultVersion: version });
    const project = await repository.findProjectById(result.id);
    expect(project).toMatchObject({ assignedEstimatorId: actor.id, programManagerId: null, status: "planning" });
    expect(project?.designWorkflowStages).toHaveLength(6);
    await expect(repository.findLeadById(result.lead!.id)).resolves.toMatchObject({ ownerId: actor.id, projectId: result.id });
    await expect(repository.listActiveProjectAccessGrants(defaultProjectManagerId, "projects")).resolves.toEqual([]);
    const events = await repository.pageAuditEvents({}, { limit: 20, offset: 0 });
    expect(events.items.filter(event => event.action === "project_created")).toMatchObject([{
      actorId: initiator.id, entityId: result.id, newValues: { programManagerId: null, projectManagerDefaultVersion: version }
    }]);
  });

  it("replays unassigned creation after a default is configured without reassigning the project", async () => {
    const { repository, actor, service } = setup("unconfigured");
    const input = { ...base, initiationKey: "unassigned-creation-intent", projectManagerDefaultVersion: 0 };
    const first = await service.initiate(actor, input);
    const manager = await repository.createUser({
      name: "New Manager", email: "new-manager@example.test", role: "site_manager", passwordHash: "unused", active: true
    });
    await repository.runInTransaction(async transaction => {
      await transaction.coordinateAuthorizationMutation();
      await transaction.saveProjectInitiationDefaults({ projectManagerId: manager.id, version: 1, updatedById: "user-super-admin", updatedAt: now.toISOString() }, 0);
    });
    await expect(service.initiate(actor, input)).resolves.toMatchObject({ id: first.id });
    await expect(repository.findProjectById(first.id)).resolves.toMatchObject({ programManagerId: null });
    expect((await repository.pageAllLeads({}, { limit: 20, offset: 0 })).total).toBe(1);
  });

  it("rejects stale defaults without project, lead, receipt, or invitation writes", async () => {
    const { repository, actor } = setup();
    const invitations = { send: vi.fn(), get: vi.fn() };
    const service = createAdminProjectService(repository, createAuditService(repository), () => now, invitations as never);
    const initiationKey = "invalid-default-intent";
    await expect(service.initiate(actor, { ...base, initiationKey, projectManagerDefaultVersion: 0 }))
      .rejects.toMatchObject({ code: "PROJECT_INITIATION_DEFAULT_VERSION_CONFLICT" });
    expect((await repository.pageAllLeads({}, { limit: 20, offset: 0 })).total).toBe(0);
    expect((await repository.pageAuditEvents({}, { limit: 20, offset: 0 })).total).toBe(0);
    const receiptId = createHash("sha256").update(`${actor.id}:${initiationKey}`).digest("hex");
    await expect(repository.findProjectInitiationReceipt(receiptId)).resolves.toBeNull();
    expect(invitations.send).not.toHaveBeenCalled();
    expect(invitations.get).not.toHaveBeenCalled();
  });

  it.each(["unconfigured", "ready"] as const)("deduplicates simultaneous attempts with a %s default and rejects changed payloads", async state => {
    const { repository, service, actor } = setup(state);
    const input = { ...base, initiationKey: "shared-creation-intent", projectManagerDefaultVersion: state === "ready" ? 1 : 0 };
    const [left, right] = await Promise.all([service.initiate(actor, input), service.initiate(actor, input)]);
    expect(left.id).toBe(right.id);
    expect((await repository.pageAllLeads({}, { limit: 20, offset: 0 })).total).toBe(1);
    await expect(service.initiate(actor, { ...input, projectName: "Changed intent" })).rejects.toMatchObject({ code: "INITIATION_KEY_REUSED" });
  });

  it.each(["ready", "unconfigured", "inactive"] as const)("preserves Design Manager identity on Designer creation with a %s default", async state => {
    const { repository, audit, seed } = setup(state);
    const designer = seed.users.find(user => user.id === "user-designer-ananya")!;
    const manager = seed.users.find(user => user.role === "design_manager")!;
    const service = createProjectService(repository, audit, () => now);
    const created = await service.create(designer, {
      name: "Designer project", clientName: base.clientName, clientEmail: base.clientEmail, clientMobile: base.clientMobile,
      clientAddress: "Pune", assignedDesignerIds: [designer.id], managerId: manager.id, location: "Pune",
      plannedStartAt: now.toISOString(), plannedEndAt: "2026-12-01T00:00:00.000Z"
    });
    const programManagerId = state === "ready" ? defaultProjectManagerId : null;
    expect(created).toMatchObject({ programManagerId, managerId: manager.id, initiatingDesignerId: designer.id });
    const events = await repository.pageAuditEvents({}, { limit: 20, offset: 0 });
    expect(events.items).toContainEqual(expect.objectContaining({
      actorId: designer.id, action: "project_created",
      newValues: expect.objectContaining({ programManagerId, projectManagerDefaultVersion: state === "unconfigured" ? 0 : 1 })
    }));
  });
});
