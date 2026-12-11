import { z } from "zod";
import { chatConflict } from "../domain/project-chat.js";
import type { ChatActor } from "../contracts/project-chat.js";
import type { NotificationService } from "../contracts/notifications.js";
import { hasPermission } from "../domain/authorization.js";
import type { EstimateRevisionApprover } from "../domain/estimate-existing-item-revision.js";
import { resolveChatMembership } from "../domain/project-chat-membership.js";
import { chatListQuerySchema, chatNotFound, parseChatInput } from "../domain/project-chat.js";
import { notificationPage, publicNotification } from "../repositories/notifications.js";
import type { ChatTransaction, ProjectChatRepository } from "../repositories/project-chat.js";
import { authenticatedChatUser, projectChatContext } from "./project-chat-context.js";
import { systemClock, type Clock } from "./workflow.js";
export const notificationReadSchema = z.object({routingMessageVersion: z.number().int().positive().optional()}).strict();

function estimateChangeRole(actor: ChatActor): EstimateRevisionApprover | undefined {
  if ((actor.role === "super_admin" || actor.role === "estimator_sales") && hasPermission(actor.role, "estimation.estimate.read")) return actor.role;
}

async function canReadEstimateChangeProject(tx: ChatTransaction, actor: ChatActor, projectId: string) {
  const role = estimateChangeRole(actor);
  if (!role) return false;
  const project = await tx.app.findProjectById(projectId);
  return project?.estimationWorkflowVersion === 3 && (role === "super_admin" || project.assignedEstimatorId === actor.id);
}

async function canReadMaterialSignoffNotification(tx: ChatTransaction, actor: ChatActor, projectId: string) {
  if (!hasPermission(actor.role, "material_signoff.read") || !["designer", "procurement"].includes(actor.role)) return false;
  const sources = await tx.sources(projectId);
  if (!sources || sources.project.estimationWorkflowVersion !== 3) return false;
  if (actor.role === "designer") {
    return sources.project.primaryDesignerId === actor.id && sources.estimates.length === 1
      && sources.estimates[0]?.designPlanDesignerId === actor.id;
  }
  if (sources.estimates.length !== 1) return false;
  const canonicalEstimateId = sources.estimates[0]?.id;
  const tasks = sources.workflowTasks.filter(task => task.estimateId === canonicalEstimateId && task.kind === "procurement" && task.assigneeRole === "procurement" && !task.supersededAt);
  return tasks.length === 1 && tasks[0]?.assigneeUserId === actor.id;
}

export function createNotificationService(options: {repository: ProjectChatRepository; clock?: Clock; onChange?: (recipientId: string) => void}): NotificationService {
  const clock = options.clock ?? systemClock;
  async function page(tx: ChatTransaction, actor: ChatActor, query: {limit: number; offset: number}) {
    await authenticatedChatUser(tx, actor, clock, "notifications.read");
    const allowed: string[] = [];
    const estimateProjects: string[] = [];
    const materialProjects: string[] = [];
    const recipientRole = estimateChangeRole(actor);
    if (hasPermission(actor.role, "chat.read")) for (const projectId of await tx.notificationProjectIds(actor.id)) {
      const sources = await tx.sources(projectId);
      if (sources && resolveChatMembership(sources, await tx.selections(projectId)).participants.some(person => person.id === actor.id)) allowed.push(projectId);
    }
    if (recipientRole) {
      for (const projectId of await tx.notificationProjectIds(actor.id, recipientRole)) {
        if (await canReadEstimateChangeProject(tx, actor, projectId)) estimateProjects.push(projectId);
      }
    }
    if (actor.role === "designer" || actor.role === "procurement") {
      for (const projectId of await tx.notificationProjectIds(actor.id, undefined, true)) {
        if (await canReadMaterialSignoffNotification(tx, actor, projectId)) materialProjects.push(projectId);
      }
    }
    const pmcIds = (hasPermission(actor.role, "pmc.payments.read") || hasPermission(actor.role, "finance.procurement_payments.manage")) ? await tx.authorizedPmcNotificationIds(actor) : [];
    const rows = await tx.notificationPage(actor.id, allowed, query.limit, query.offset, recipientRole
      ? { projectIds: estimateProjects, recipientRole } : undefined, materialProjects, pmcIds);
    const actionable = recipientRole && hasPermission(recipientRole, "estimation.estimate.save")
      ? await tx.actionableEstimateChangeNotifications(actor.id, recipientRole, rows.items) : undefined;
    return notificationPage(rows, query.limit, query.offset, actionable);
  }
  return {
    async list(actor, input) {
      const query = parseChatInput(chatListQuerySchema, input);
      return options.repository.snapshot(tx => page(tx, actor, query));
    },
    async read(actor, id, input) {
      const value = parseChatInput(notificationReadSchema, input ?? {});
      const result = await options.repository.mutate(async tx => {
        await authenticatedChatUser(tx, actor, clock, "notifications.read");
        const row = await tx.notification(id, actor.id);
        if (!row) chatNotFound();
        const recipientRole = estimateChangeRole(actor);
        if ((row.type === "pmc.payment.updated" || row.type === "pmc.award.updated" || row.type === "vendor.payment.updated")) {
          if (!(row.type === "vendor.payment.updated" ? hasPermission(actor.role, "vendor.payments.read") || hasPermission(actor.role, "finance.procurement_payments.manage") : hasPermission(actor.role, "pmc.payments.read")) || !(await tx.authorizedPmcNotificationIds(actor)).includes(row.id)) chatNotFound();
        } else if (row.type === "estimate.change.requested") {
          if (!row.estimateChange || !recipientRole || row.estimateChangeRecipientRole !== recipientRole ||
            !await canReadEstimateChangeProject(tx, actor, row.projectId)) chatNotFound();
        } else if (row.type === "material.signoff.updated") {
          if (actor.role !== row.materialSignoffRole || !await canReadMaterialSignoffNotification(tx, actor, row.projectId)) chatNotFound();
        } else await projectChatContext(tx, actor, row.projectId, clock);
        if (row.routing && value.routingMessageVersion !== row.routing.messageVersion) chatConflict("This alert changed. Review the latest alert before marking it read.");
        await tx.readNotification(id, actor.id, clock().toISOString());
        const saved = (await tx.notification(id, actor.id))!;
        const actionable = saved.type === "estimate.change.requested" && recipientRole && hasPermission(recipientRole, "estimation.estimate.save")
          ? (await tx.actionableEstimateChangeNotifications(actor.id, recipientRole, [saved])).has(id) : false;
        return publicNotification(saved, actionable);
      });
      options.onChange?.(actor.id);
      return result;
    },
    async deliver(actor, enqueue) {
      const snapshot = await options.repository.mutate(tx => page(tx, actor, {limit: 20, offset: 0}));
      enqueue(snapshot);
    }
  };
}
