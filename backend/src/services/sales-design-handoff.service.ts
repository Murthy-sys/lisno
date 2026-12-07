import { z } from "zod";
import { SALES_DESIGN_HANDOFF_SECTIONS } from "../contracts/sales-design-handoff-fields.js";
import type { HandoffAnswers, SalesDesignHandoff } from "../domain/sales-design-handoff.js";
import { ApiError } from "../middleware/errors.js";
import { RepositoryConflictError, type AppRepository, type ProjectRecord } from "../repositories/types.js";
import type { AuditService } from "./audit.service.js";
import type { PublicUser } from "./auth.service.js";
import { requireActor, type Clock } from "./workflow.js";

export const handoffVersionSchema = z.object({ expectedVersion: z.number().int().nonnegative().safe() }).strict();
export const handoffSaveSchema = handoffVersionSchema.extend({
  answers: z.record(z.union([z.string().trim().max(2000), z.boolean(), z.array(z.string().max(200)).max(25)])),
  acknowledge: z.boolean().optional()
}).strict();

export function handoffDesignerId(project: ProjectRecord | null) {
  if (!project) return null;
  if (project.primaryDesignerId || project.estimationWorkflowVersion === 3) return project.primaryDesignerId ?? null;
  const assigned = [...new Set(project.assignedDesignerIds)];
  if (assigned.length === 1) return assigned[0]!;
  const initiator = project.initiatingDesignerId;
  return initiator && (!assigned.length || assigned.includes(initiator)) ? initiator : null;
}

function missing(): never {
  throw new ApiError(404, "NOT_FOUND", "The requested resource was not found.");
}

function conflict(message = "The handoff changed. Refresh and try again."): never {
  throw new ApiError(409, "SALES_DESIGN_HANDOFF_CONFLICT", message);
}

const emptyHandoff: SalesDesignHandoff = { version: 0, answers: {}, salesAcknowledgement: null, designerAcknowledgement: null };

export function validateHandoffAnswers(input: HandoffAnswers, acknowledge: boolean): HandoffAnswers {
  const answers: HandoffAnswers = {};
  const problems: string[] = [];
  for (const section of SALES_DESIGN_HANDOFF_SECTIONS) {
    for (const { key, label, kind, options, mustBeYes } of section.fields) {
      if (kind === "messaging") continue;
      const value = input[key];
      const valid = kind === "boolean" ? typeof value === "boolean"
        : kind === "multi" ? Array.isArray(value) && (!acknowledge || value.length > 0) && value.every(item => options?.includes(item)) && new Set(value).size === value.length
          : typeof value === "string" && Boolean(options?.includes(value));
      if (valid) {
        answers[key] = value!;
        if (acknowledge && mustBeYes && value !== true) problems.push(`${label} must be confirmed.`);
      } else if (value !== undefined || acknowledge) problems.push(`Choose a valid answer for ${label}.`);
    }
    const remarks = input[section.remarksKey];
    if (typeof remarks === "string") answers[section.remarksKey] = remarks;
    else if (remarks !== undefined) problems.push(`Enter text for ${section.title} remarks.`);
  }
  if (Object.keys(input).some(key => !Object.hasOwn(answers, key)) && !problems.length) problems.push("The form contains an unsupported answer.");
  if (problems.length) throw new ApiError(400, "INVALID_HANDOFF_ANSWERS", problems.join(" "));
  return answers;
}

async function handoffScope(repository: AppRepository, actor: PublicUser, scope: { estimateId: string } | { projectId: string }) {
  await requireActor(repository, actor);
  const isSales = "estimateId" in scope;
  if (actor.role !== (isSales ? "estimator_sales" : "designer")) missing();
  const estimate = await repository.findHandoffEstimate(scope);
  if (!estimate) missing();
  const project = estimate.projectId ? await repository.findProjectById(estimate.projectId) : null;
  const lead = await repository.findLeadById(estimate.leadId);
  if (!lead || lead.ownerId !== estimate.ownerId || (lead.projectId && lead.projectId !== estimate.projectId)) missing();
  if (isSales) {
    if (actor.id !== estimate.ownerId || (project?.assignedEstimatorId && project.assignedEstimatorId !== actor.id)) missing();
  } else if (!project?.designWorkflowStages?.some(stage => stage.type === "internal_kickoff") || handoffDesignerId(project) !== actor.id) missing();
  const saved = estimate.handoff ?? emptyHandoff;
  const completed = Boolean(project && (await repository.findDesignWorkflowState(project.id))?.stages.internal_kickoff?.completedAt);
  return { estimate, project, lead, isSales, saved, completed };
}

async function handoffView(repository: AppRepository, scope: Awaited<ReturnType<typeof handoffScope>>, record = scope.saved) {
  const { estimate, project, lead, isSales, completed } = scope;
  const designerId = handoffDesignerId(project);
  const salesOwner = estimate.ownerId ? await repository.findUserById(estimate.ownerId) : null;
  const designer = designerId ? await repository.findUserById(designerId) : null;
  return {
    ...record,
    answers: isSales || record.salesAcknowledgement ? record.answers : {},
    // Project Messaging currently has a single thread and no group-creation evidence.
    groupsCreated: null,
    header: { projectId: project?.id ?? null, leadId: lead.id, clientName: project?.clientName ?? lead.clientName,
      salesOwner: salesOwner?.name ?? null, designer: designer?.name ?? null, createdAt: estimate.createdAt ?? lead.createdAt },
    canEdit: isSales && !completed && !record.salesAcknowledgement,
    canAcknowledge: !completed && (isSales ? !record.salesAcknowledgement : Boolean(record.salesAcknowledgement && !record.designerAcknowledgement))
  };
}

export function createSalesDesignHandoffService(repository: AppRepository, audit: AuditService, clock: Clock) {
  async function write(actor: PublicUser, input: { estimateId: string } | { projectId: string },
    expectedVersion: number, build: (scope: Awaited<ReturnType<typeof handoffScope>>) => SalesDesignHandoff) {
    try {
      return await repository.runInTransaction(async tx => {
        await tx.coordinateAuthorizationMutation();
        const scope = await handoffScope(tx, actor, input);
        const updated = build(scope);
        if (updated === scope.saved) return handoffView(tx, scope);
        if (scope.completed) conflict("Internal Kick off is complete. This handoff is read-only.");
        if (scope.saved.version !== expectedVersion) conflict();
        await tx.saveSalesDesignHandoff(scope.estimate, updated);
        if (updated.salesAcknowledgement !== scope.saved.salesAcknowledgement || updated.designerAcknowledgement !== scope.saved.designerAcknowledgement) {
          const acknowledgement = (scope.isSales ? updated.salesAcknowledgement : updated.designerAcknowledgement)!;
          await audit.append({ actorId: actor.id, action: "sales_design_handoff_acknowledged", entityType: "estimate", entityId: scope.estimate.id,
            occurredAt: acknowledgement.at, newValues: { role: actor.role, formVersion: acknowledgement.version } }, tx);
        }
        return handoffView(tx, scope, updated);
      });
    } catch (error) {
      if (error instanceof RepositoryConflictError) conflict();
      throw error;
    }
  }

  return {
    async list(actor: PublicUser, pagination: { limit: number; offset: number }) {
      await requireActor(repository, actor);
      if (actor.role !== "estimator_sales") missing();
      return { ...await repository.pageSalesDesignHandoffs(actor.id, pagination), ...pagination };
    },
    async read(actor: PublicUser, input: { estimateId: string } | { projectId: string }) {
      return handoffView(repository, await handoffScope(repository, actor, input));
    },
    save(actor: PublicUser, estimateId: string, input: z.infer<typeof handoffSaveSchema>) {
      const acknowledge = input.acknowledge === true;
      return write(actor, { estimateId }, input.expectedVersion, ({ saved }) => {
        const answers = validateHandoffAnswers(input.answers, acknowledge);
        if (saved.salesAcknowledgement) {
          if (acknowledge && saved.salesAcknowledgement.actorId === actor.id && saved.salesAcknowledgement.version === input.expectedVersion + 1 &&
            JSON.stringify(answers) === JSON.stringify(saved.answers)) return saved;
          conflict("Sales already acknowledged this handoff.");
        }
        const version = saved.version + 1;
        return { ...saved, version, answers, salesAcknowledgement: acknowledge ? { actorId: actor.id, at: clock().toISOString(), version } : null };
      });
    },
    acknowledge(actor: PublicUser, projectId: string, input: z.infer<typeof handoffVersionSchema>) {
      return write(actor, { projectId }, input.expectedVersion, ({ saved }) => {
        if (!saved.salesAcknowledgement) conflict("Sales must acknowledge the handoff first.");
        if (saved.designerAcknowledgement) {
          if (saved.designerAcknowledgement.actorId === actor.id && saved.version === input.expectedVersion + 1) return saved;
          conflict("The Designer already acknowledged this handoff.");
        }
        return { ...saved, version: saved.version + 1, designerAcknowledgement: {
          actorId: actor.id, at: clock().toISOString(), version: saved.salesAcknowledgement.version
        } };
      });
    }
  };
}
