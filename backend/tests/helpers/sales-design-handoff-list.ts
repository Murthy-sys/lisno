import { expect } from "vitest";
import { demoSeedData } from "../../src/seed/data.js";
import type { AppRepository, EstimateSummaryRecord, LeadRecord } from "../../src/repositories/types.js";
import { createAuditService } from "../../src/services/audit.service.js";
import { createSalesDesignHandoffService } from "../../src/services/sales-design-handoff.service.js";
import { acknowledgedHandoffFixture } from "./sales-design-handoff.js";
import { emptyDesignWorkflowState } from "../../src/domain/design-workflow-state.js";

export function listFixture() {
  const seed = structuredClone(demoSeedData);
  const actor = seed.users.find(user => user.role === "estimator_sales")!;
  const other = { ...actor, id: "other-sales", email: "other@example.test", emailNormalized: "other@example.test" };
  seed.users.push(other);
  seed.leads = [];
  seed.estimateSummaries = [];
  seed.projects = [{ ...seed.projects[0]!, id: "project-a", name: "Project A", clientName: "Client A", assignedEstimatorId: actor.id },
    { ...seed.projects[0]!, id: "project-b", name: "Project B", clientName: "Client B", assignedEstimatorId: other.id }];
  const add = (id: string, projectId: string | null, ownerId = actor.id) => {
    const lead: LeadRecord = { id: `lead-${id}`, projectId, ownerId, clientName: `Client ${id}`, projectName: `Project ${id}`,
      clientEmail: "client@example.test", clientMobile: "", location: "", propertyType: "", budgetMin: null, budgetMax: null, source: "", stage: "new",
      nextAction: "", nextActionAt: "2026-12-01T00:00:00.000Z", builder: null, areaSqft: null, targetHandoverAt: null, notes: null, latestActivityAt: null,
      createdAt: "2026-12-01T00:00:00.000Z", updatedAt: "2026-12-01T00:00:00.000Z" };
    const estimate: EstimateSummaryRecord = { id, leadId: lead.id, projectId, ownerId, version: 1, status: "draft", subtotal: 0, gst: 0, total: 0,
      clientDecisionAt: null, clientDecisionSource: null, approvedBaseline: null, clientReview: null, assignedAdminId: null, createdAt: lead.createdAt, updatedAt: lead.updatedAt };
    seed.leads.push(lead); seed.estimateSummaries!.push(estimate);
    return { lead, estimate };
  };
  add("01-unstarted", "project-a");
  add("02-draft", null).estimate.salesDesignHandoff = { version: 1, answers: { secret: "never list answers" }, salesAcknowledgement: null, designerAcknowledgement: null };
  const acknowledged = acknowledgedHandoffFixture(actor.id, "designer", "2026-12-01T00:00:00.000Z");
  add("03-waiting", null).estimate.salesDesignHandoff = { ...acknowledged, version: 1, designerAcknowledgement: null };
  add("04-done", null).estimate.salesDesignHandoff = acknowledged;
  add("05-stale", null).estimate.salesDesignHandoff = { ...acknowledged, version: 9 };
  add("06-legacy", "project-a").estimate.projectId = null;
  add("07-dangling", "deleted-project");
  add("08-other", "project-b", other.id);
  add("09-reassigned", "project-b");
  add("10-conflict", "project-a").estimate.projectId = "deleted-project";
  add("11-lead-reassigned", null).lead.ownerId = other.id;
  const missing = add("12-missing-lead", null); seed.leads = seed.leads.filter(lead => lead.id !== missing.lead.id);
  const workflow = emptyDesignWorkflowState("project-a");
  workflow.stages.internal_kickoff = { completedAt: "2026-12-02T00:00:00.000Z" } as typeof workflow.stages.internal_kickoff;
  seed.designWorkflowStates = [workflow];
  return { seed, actor, other };
}

export async function verifyList(repository: AppRepository, actor: ReturnType<typeof listFixture>["actor"]) {
  const service = createSalesDesignHandoffService(repository, createAuditService(repository), () => new Date());
  const page = await service.list(actor, { limit: 3, offset: 2 });
  expect(page).toMatchObject({ total: 7, limit: 3, offset: 2 });
  expect(page.items.map(item => item.estimateId)).toEqual(["03-waiting", "04-done", "05-stale"]);
  expect(page.items.map(item => item.status)).toEqual(["awaiting_designer", "acknowledged", "awaiting_designer"]);
  expect(page.items.every(item => item.readOnly)).toBe(true);
  const all = await service.list(actor, { limit: 100, offset: 0 });
  expect(all.items[0]).toMatchObject({ status: "not_started", readOnly: true, projectName: "Project A", clientName: "Client A" });
  expect(all.items[1]).toMatchObject({ status: "draft", readOnly: false, projectId: null });
  expect(all.items[5]).toMatchObject({ projectId: "project-a" });
  expect(all.items[6]).toMatchObject({ projectId: null, projectName: "Project 07-dangling" });
  for (const row of all.items) {
    expect(Object.keys(row).sort()).toEqual(["clientName", "estimateId", "leadId", "projectId", "projectName", "readOnly", "status", "version"].sort());
    expect((await service.read(actor, { estimateId: row.estimateId })).header.projectId).toBe(row.projectId);
  }
  expect(await service.list(actor, { limit: 2, offset: 99 })).toEqual({ items: [], total: 7, limit: 2, offset: 99 });
}

