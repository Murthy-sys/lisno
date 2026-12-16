import { describe, expect, it, vi } from "vitest";
import { createMemoryRepository } from "../src/repositories/memory.js";
import { demoSeedData } from "../src/seed/data.js";
import { createAdminProjectService } from "../src/services/admin-project.service.js";
import { createAuditService } from "../src/services/audit.service.js";
import { createProjectService } from "../src/services/project.service.js";
import { defaultProjectManagerId, withProjectInitiationDefault } from "./helpers/project-initiation-defaults.js";

const now = new Date("2026-11-15T10:00:00.000Z");
const base = {
  clientName: "Default test client", clientEmail: "default-client@example.test", clientMobile: "9000000000",
  projectName: "First project", propertyType: "Apartment", leadTemperature: "warm", nextActionType: "site_visit", nextActionAt: "2026-11-20T10:00:00.000Z"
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
  it("creates a Sales-owned lead unassigned even with a configured default and no Sales Manager grant", async () => {
    const { repository, service, actor } = setup();
    const result = await service.initiate(actor, { ...base, projectManagerDefaultVersion: 1 });
    await expect(repository.findProjectById(result.id)).resolves.toMatchObject({
      assignedEstimatorId: actor.id, programManagerId: null, managerId: null
    });
    await expect(repository.findLeadById(result.lead!.id)).resolves.toMatchObject({ ownerId: actor.id });
    for (const id of [defaultProjectManagerId, "user-admin", actor.id]) {
      await expect(repository.listActiveProjectAccessGrants(id, "projects")).resolves.toEqual([]);
    }
    const events = await repository.pageAuditEvents({}, { limit: 20, offset: 0 });
    expect(events.items.map(event => event.action).sort()).toEqual(["lead_created", "project_created"]);
    expect(events.items).toContainEqual(expect.objectContaining({
      actorId: actor.id, action: "project_created",
      newValues: expect.objectContaining({ programManagerId: null })
    }));
    expect(events.items.find(event => event.action === "project_created")?.newValues).not.toHaveProperty("projectManagerDefaultVersion");
  });

  it("keeps both existing and future Admin projects unassigned when the configured default changes", async () => {
    const { repository, service, seed } = setup();
    const actor = seed.users.find(user => user.role === "admin")!;
    const firstInput = { ...base, initiationKey: "default-first-intent", projectManagerDefaultVersion: 1 };
    const first = await service.initiate(actor, firstInput);
    const secondManager = await repository.createUser({ name: "Second Manager", email: "second-pm@example.test", role: "site_manager", passwordHash: "unused", active: true });
    await repository.runInTransaction(async transaction => {
      await transaction.coordinateAuthorizationMutation();
      await transaction.saveProjectInitiationDefaults({ projectManagerId: secondManager.id, version: 2, updatedById: "user-super-admin", updatedAt: now.toISOString() }, 1);
    });
    const second = await service.initiate(actor, { ...base, projectName: "Second project", initiationKey: "default-second-intent", projectManagerDefaultVersion: 1 });
    expect((await repository.findProjectById(first.id))?.programManagerId).toBeNull();
    expect((await repository.findProjectById(second.id))?.programManagerId).toBeNull();
    await expect(service.initiate(actor, firstInput)).resolves.toMatchObject({ id: first.id });
    expect((await repository.pageAllLeads({}, { limit: 20, offset: 0 })).total).toBe(2);
  });

  describe.each(["admin", "super_admin", "estimator_sales"] as const)("%s initiation", role => {
    it.each(["ready", "unconfigured", "inactive", "stale"] as const)("creates unassigned with %s defaults", async state => {
      const { repository, service, seed } = setup(state === "stale" ? "ready" : state);
      const actor = seed.users.find(user => user.role === role)!;
      const created = await service.initiate(actor, { ...base, initiationKey: "default-independent-intent", projectManagerDefaultVersion: state === "stale" ? 0 : 1 });
      expect((await repository.findProjectById(created.id))?.programManagerId).toBeNull();
      const event = (await repository.pageAuditEvents({}, { limit: 20, offset: 0 })).items.find(event => event.action === "project_created")!;
      expect(event).toMatchObject({ actorId: actor.id, newValues: { programManagerId: null } });
      expect(event.newValues).not.toHaveProperty("projectManagerDefaultVersion");
      expect((await repository.pageAllLeads({}, { limit: 20, offset: 0 })).total).toBe(1);
    });

    it("does not consult unavailable default storage", async () => {
      const { repository, seed } = setup();
      const actor = seed.users.find(user => user.role === role)!;
      const readDefaults = vi.fn().mockRejectedValue(new Error("Default storage unavailable"));
      const guarded = { ...repository, runInTransaction: ((operation: Parameters<typeof repository.runInTransaction>[0]) =>
        repository.runInTransaction(transaction => operation({ ...transaction, findProjectInitiationDefaults: readDefaults }))) as typeof repository.runInTransaction };
      const service = createAdminProjectService(guarded, createAuditService(repository), () => now);
      const created = await service.initiate(actor, base);
      expect((await repository.findProjectById(created.id))?.programManagerId).toBeNull();
      expect(readDefaults).not.toHaveBeenCalled();
    });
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
