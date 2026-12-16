import { describe, expect, it } from "vitest";
import { createMemoryRepository } from "../src/repositories/memory.js";
import { demoSeedData } from "../src/seed/data.js";
import { createAdminProjectService } from "../src/services/admin-project.service.js";
import { createLeadService } from "../src/services/lead.service.js";
import { createAuditService } from "../src/services/audit.service.js";

const clock = () => new Date("2026-12-16T00:00:00.000Z");
const input = { clientName: "Synthetic client", clientEmail: "unassigned@example.test", clientMobile: "9000000000",
  projectName: "Unassigned project", propertyType: "Apartment", leadTemperature: "warm", nextActionType: "site_visit", nextActionAt: "2026-12-20T00:00:00.000Z" };
function setup(configure?: (seed: typeof demoSeedData) => void) {
  const seed = structuredClone(demoSeedData);
  seed.projects = []; seed.leads = []; seed.projectAccessGrants = []; seed.auditEvents = [];
  const sales = seed.users.find(user => user.role === "estimator_sales")!;
  seed.users.push({ ...sales, id: "second-sales", email: "second-sales@example.test", emailNormalized: "second-sales@example.test" });
  configure?.(seed);
  const repository = createMemoryRepository(seed);
  const audit = createAuditService(repository);
  return { seed, repository, service: createAdminProjectService(repository, audit, clock), leads: createLeadService(repository, audit, clock) };
}

describe("Initiation without Sales selection", () => {
  it.each(["admin", "super_admin"] as const)("creates an unassigned project and Lead for %s without granting Sales access", async role => {
    const { seed, repository, service, leads } = setup();
    const actor = seed.users.find(user => user.role === role)!;
    const request = { ...input, initiationKey: `unassigned-${role}` };
    const created = await service.initiate(actor, request);
    expect(created.estimator).toBeNull();
    expect(await repository.findProjectById(created.id)).toMatchObject({ assignedEstimatorId: null });
    expect(await repository.findLeadById(created.lead!.id)).toMatchObject({ ownerId: null });
    expect(await service.get(actor, created.id)).toMatchObject({ id: created.id, estimator: null });
    for (const sales of seed.users.filter(user => user.role === "estimator_sales")) {
      expect((await leads.page(sales, {}, { limit: 20, offset: 0 })).items).toEqual([]);
      await expect(leads.get(sales, created.lead!.id)).rejects.toMatchObject({ status: 404 });
      expect(await repository.findSalesInitiatedProject(sales, created.id)).toBeNull();
    }
    const events = (await repository.pageAuditEvents({}, { limit: 20, offset: 0 })).items;
    expect(events.find(event => event.action === "project_created")).toMatchObject({ actorId: actor.id, newValues: { assignedEstimatorId: null } });
    expect(events.find(event => event.action === "lead_created")).toMatchObject({ actorId: actor.id, newValues: { ownerId: null } });
    expect(await service.initiate(actor, request)).toMatchObject({ id: created.id, estimator: null });
    expect((await repository.pageAllLeads({}, { limit: 20, offset: 0 })).total).toBe(1);
    expect((await repository.pageAuditEvents({}, { limit: 20, offset: 0 })).total).toBe(events.length);
  });

  it("preserves authenticated Sales ownership and valid legacy Admin assignments", async () => {
    const { seed, repository, service } = setup();
    const sales = seed.users.find(user => user.role === "estimator_sales")!;
    const admin = seed.users.find(user => user.role === "admin")!;
    for (const [actor, assignment] of [[sales, {}], [admin, { estimatorId: "second-sales" }]] as const) {
      const request = { ...input, ...assignment, initiationKey: `owned-${actor.id}` };
      const created = await service.initiate(actor, request);
      const ownerId = actor === sales ? sales.id : "second-sales";
      expect(created.estimator?.id).toBe(ownerId);
      expect(await repository.findLeadById(created.lead!.id)).toMatchObject({ ownerId });
      expect((await service.initiate(actor, request)).estimator?.id).toBe(ownerId);
    }
    await expect(service.initiate(sales, { ...input, estimatorId: "second-sales" })).rejects.toMatchObject({ status: 400 });
    await expect(service.initiate(admin, { ...input, estimatorId: "unknown" })).rejects.toMatchObject({ status: 400 });
    expect((await repository.pageAllLeads({}, { limit: 20, offset: 0 })).total).toBe(2);
  });

  it.each(["inactive", "deleted", "wrong-role"] as const)("rejects explicit %s Sales assignments without creating records", async state => {
    const { seed, repository, service } = setup(seed => {
      const sales = seed.users.find(user => user.id === "second-sales")!;
      if (state === "inactive") sales.active = false;
      else if (state === "deleted") sales.deletedAt = clock().toISOString();
      else sales.role = "designer";
    });
    const admin = seed.users.find(user => user.role === "admin")!;
    await expect(service.initiate(admin, { ...input, estimatorId: "second-sales" })).rejects.toMatchObject({ status: 400 });
    expect((await repository.pageAllLeads({}, { limit: 20, offset: 0 })).total).toBe(0);
  });
});
