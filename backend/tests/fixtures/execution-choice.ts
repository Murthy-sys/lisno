import { newQuotationLifecycle } from "../../src/domain/estimation-lifecycle.js";
import { quotationSnapshotDigest } from "../../src/services/quotation-digest.js";
import { createProjectDesignWorkflow } from "../../src/domain/design-workflow.js";
import { emptyDesignWorkflowState } from "../../src/domain/design-workflow-state.js";
import { createMemoryRepository } from "../../src/repositories/memory.js";
import type { SeedData } from "../../src/repositories/types.js";
import { demoSeedData } from "../../src/seed/data.js";
import { createAuditService } from "../../src/services/audit.service.js";
import type { PublicUser } from "../../src/services/auth.service.js";
import { createDesignWorkflowStateService, type WorkflowActionInput } from "../../src/services/design-workflow-state.service.js";
import { createProjectService } from "../../src/services/project.service.js";

export const CHOICE_NOW = new Date("2026-11-27T12:00:00.000Z");
export const KEYS_AT = "2026-11-26T10:00:00.000Z";
export function approvedChoiceEstimate(projectId: string, clientId: string) {
  const snapshot = { clientName: "Client", projectName: "Home", location: "Pune", propertyType: "residential",
    rooms: [], scopes: [], lineItems: [], subtotal: 100, gst: 0, total: 100 };
  const sourceDigest = quotationSnapshotDigest(snapshot);
  const estimation = { ...newQuotationLifecycle(), phase: "post" as const,
    preApproval: { reviewRoundId: "execution-pre-round", estimateVersion: 3, approvedAt: KEYS_AT } };
  const estimate = { id: "execution-estimate", projectId, leadId: "execution-lead", version: 4, status: "client_approved" as const,
    ...snapshot, clientDecisionAt: KEYS_AT, clientDecisionSource: "client_portal" as const, approvedBaseline: null,
    clientReview: null, assignedAdminId: "execution-admin", createdAt: KEYS_AT, updatedAt: KEYS_AT };
  const round = { id: "execution-pre-round", projectId, leadId: estimate.leadId, estimateId: estimate.id, estimateVersion: 3,
    sendGeneration: 1, status: "approved" as const, decision: "approve" as const, decisionSource: "client_portal" as const,
    decidedById: clientId, decidedAt: KEYS_AT, createdAt: KEYS_AT, proofValid: false, phase: "pre" as const,
    workflowVersion: 3 as const, estimateSnapshot: snapshot, sourceDigest, submittedById: "execution-sales", pricedRevision: 1,
    salesApproval: { actorId: "execution-sales", estimateVersion: 3, pricedRevision: 1, sourceDigest, approvedAt: KEYS_AT } };
  return { estimate, estimation, round };
}

export function executionChoiceFixture(configure?: (seed: SeedData) => void) {
  const seed = structuredClone(demoSeedData), project = seed.projects[0]!;
  const users = Object.fromEntries(["client", "designer", "admin", "super_admin", "finance_head", "design_manager", "estimator_sales"].map(role => {
    const user = seed.users.find(row => row.role === role)!;
    return [role, { id: user.id, role: user.role, name: user.name, email: user.email } satisfies PublicUser];
  }));
  const client = seed.users.find(row => row.id === users.client!.id)!;
  const otherClient = { ...client, id: "execution-other-client", name: "Other Client", email: "other-choice@example.test", emailNormalized: "other-choice@example.test" };
  seed.users.push(otherClient);
  users.other = { id: otherClient.id, role: "client", name: otherClient.name, email: otherClient.email };
  project.clientId = users.client!.id; project.assignedDesignerIds = [users.designer!.id];
  project.primaryDesignerId = users.designer!.id; project.managerId = users.design_manager!.id;
  project.assignedEstimatorId = users.estimator_sales!.id;
  delete project.estimationWorkflowVersion;
  project.designWorkflowStages = createProjectDesignWorkflow(project.id);
  seed.projectAccessGrants.push({ id: "choice-admin-scope", projectId: project.id, userId: users.admin!.id, module: "projects", source: "admin_initiator", active: true,
    grantedById: users.admin!.id, grantedAt: KEYS_AT, revokedAt: null, revokedById: null, revocationReason: null, version: 1, createdAt: KEYS_AT, updatedAt: KEYS_AT, accessRequestId: null });
  const state = { ...emptyDesignWorkflowState(project.id), version: 3, initialPaymentAt: KEYS_AT };
  seed.estimateSummaries = [approvedChoiceEstimate(project.id, client.id).estimate];
  seed.designWorkflowStates = [state];
  seed.projects[1]!.clientId = otherClient.id;
  seed.projects[1]!.designWorkflowStages = createProjectDesignWorkflow(seed.projects[1]!.id);
  configure?.(seed);
  const repository = createMemoryRepository(seed), audit = createAuditService(repository);
  const service = createDesignWorkflowStateService(repository, audit, () => CHOICE_NOW);
  const projects = createProjectService(repository, audit, () => CHOICE_NOW);
  const command: WorkflowActionInput = { action: "execution_path_select", expectedVersion: 3, note: "", idempotencyKey: "execution-choice-first-save",
    stageId: `${project.id}:design-stage:key_collection`, data: { optionId: "option_1", definitionVersion: 1, acknowledgedIrreversible: true } };
  return { seed, project, users, repository, audit, service, projects, command,
    state: () => repository.findDesignWorkflowState(project.id),
    view: async (actor = users.client!) => (await projects.designWorkflow(actor, project.id)).executionChoice };
}
