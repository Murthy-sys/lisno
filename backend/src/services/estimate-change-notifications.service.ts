import { createHash } from "node:crypto";
import type { ClientSession } from "mongoose";
import type { EstimateChangeNotification } from "../contracts/notifications.js";
import { hasPermission } from "../domain/authorization.js";
import { ChatNotificationModel } from "../models/ChatNotification.js";
import { ProjectModel } from "../models/Project.js";
import { UserModel } from "../models/User.js";

interface EstimateChangeNotificationInput extends Omit<EstimateChangeNotification, "actionable"> {
  projectId: string;
  salesId: string;
  actorId?: string;
}

/** Write inbox entries in the same transaction as the pending estimate change. */
export async function recordEstimateChangeNotifications(input: EstimateChangeNotificationInput, session: ClientSession) {
  const { projectId, requestId, salesId, approverRole, changeKind } = input;
  const project = await ProjectModel.findOne({ _id: projectId, assignedEstimatorId: salesId, estimationWorkflowVersion: 3 })
    .select({ name: 1, primaryDesignerId: 1 }).session(session).lean();
  if (!project) return;

  const recipients = await UserModel.find({ active: true, deletedAt: null, $or: [
    { _id: salesId, role: "estimator_sales" }, { role: "super_admin" }
  ] }).select({ role: 1 }).session(session).lean();
  if (!recipients.length) return;

  const actorId = input.actorId ?? project.primaryDesignerId;
  if (typeof actorId !== "string" || !actorId) return;
  const actor = await UserModel.findById(actorId).select({ name: 1 }).session(session).lean();
  const createdAt = new Date().toISOString();
  const label = approverRole === "estimator_sales" ? "assigned Sales" : "Super Admin";
  const excerpt = changeKind === "add" ? `An estimate item addition was submitted for ${label} review.`
    : `An estimate item edit was submitted for ${label} review.`;

  for (const recipient of recipients) {
    if (!hasPermission(recipient.role, "estimation.estimate.read") || !hasPermission(recipient.role, "chat.read")) continue;
    const recipientId = String(recipient._id);
    const id = createHash("sha256").update(JSON.stringify([requestId, recipientId])).digest("hex");
    await ChatNotificationModel.updateOne({ _id: `estimate-change-${id}` }, { $setOnInsert: {
      recipientId, projectId, projectName: project.name, messageId: requestId,
      type: "estimate.change.requested", estimateChange: { requestId, changeKind, approverRole },
      estimateChangeRecipientRole: recipient.role, actor: { id: actorId, name: actor?.name ?? "Designer" },
      excerpt, createdAt, readAt: null, email: { status: "disabled", attempts: 0 }
    } }, { session, upsert: true, runValidators: true });
  }
}
