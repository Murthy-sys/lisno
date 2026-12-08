import type { ClientSession } from "mongoose";
import { lcDigest } from "../domain/procurement-lifecycle.js";
import { ChatNotificationModel } from "../models/ChatNotification.js";
import { ProjectModel } from "../models/Project.js";
import { ProjectWorkflowTaskModel } from "../models/ProjectWorkflowTask.js";
import { UserModel } from "../models/User.js";

interface PmcAwardTransition {
  projectId: string; awardId: string; proposalRevisionId: string; clientId: string;
  kind: "requested" | "approved" | "rejected";
  actor: { id: string; name: string }; occurredAt: string;
}

/** In-app only; the enclosing award transaction owns delivery and deduplication. */
export async function notifyPmcAwardTransition(session: ClientSession, event: PmcAwardTransition) {
  const project = await ProjectModel.findById(event.projectId).select({ name: 1, clientId: 1 }).session(session).lean();
  if (!project || project.clientId !== event.clientId) return;
  const recipients: Array<{ id: string; role: "client" | "procurement" }> = [];
  if (event.kind === "requested") recipients.push({ id: event.clientId, role: "client" });
  else {
    const tasks = await ProjectWorkflowTaskModel.find({ projectId: event.projectId, kind: "procurement", assigneeRole: "procurement", supersededAt: null })
      .select({ assigneeUserId: 1 }).limit(2).session(session).lean();
    if (tasks.length === 1 && tasks[0]!.assigneeUserId) recipients.push({ id: String(tasks[0]!.assigneeUserId), role: "procurement" });
  }
  const messageId = `pmc-award-${lcDigest([event.awardId, event.proposalRevisionId, event.kind])}`;
  const excerpt = event.kind === "requested" ? "Review the PMC vendor award and payment schedule for approval."
    : event.kind === "approved" ? "The client approved the PMC vendor award and payment schedule."
    : "The client rejected the PMC vendor award and payment schedule.";
  for (const recipient of recipients) {
    if (!await UserModel.exists({ _id: recipient.id, role: recipient.role, active: true, deletedAt: null }).session(session)) continue;
    await ChatNotificationModel.updateOne({ recipientId: recipient.id, messageId }, { $setOnInsert: {
      _id: `pmc-award-alert-${lcDigest([messageId, recipient.id])}`, recipientId: recipient.id, messageId,
      projectId: event.projectId, projectName: project.name, type: "pmc.award.updated", actor: event.actor,
      excerpt, createdAt: event.occurredAt, readAt: null,
      pmcAward: { awardId: event.awardId, proposalRevisionId: event.proposalRevisionId, clientId: event.clientId, recipientRole: recipient.role },
      email: { status: "disabled", attempts: 0 }
    } }, { session, upsert: true, runValidators: true });
  }
}
