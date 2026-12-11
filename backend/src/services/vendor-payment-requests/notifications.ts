import type { ClientSession } from "mongoose";
import { ChatNotificationModel } from "../../models/ChatNotification.js";
import { ProjectModel } from "../../models/Project.js";
import { ProjectWorkflowTaskModel } from "../../models/ProjectWorkflowTask.js";
import { UserModel } from "../../models/User.js";
import { lcDigest } from "../../domain/procurement-lifecycle.js";
import type { PublicUser } from "../auth.service.js";
export async function notifyVendorPaymentRequest(session: ClientSession, request: { _id: string; projectId: string; vendorId: string }, actor: PublicUser, kind: "requested" | "approved" | "rejected", at: Date) {
  const project = await ProjectModel.findById(request.projectId).session(session).lean();
  if (!project) return;
  let recipientId: string | null = null;
  const recipientRole = kind === "requested" ? "finance_head" : "vendor";
  if (kind === "requested") {
    const tasks = await ProjectWorkflowTaskModel.find({ projectId: request.projectId, kind: "finance", assigneeRole: "finance_head", supersededAt: null }).limit(2).session(session).lean();
    if (tasks.length === 1) recipientId = tasks[0]!.assigneeUserId ?? null;
  } else {
    const users = await UserModel.find({ vendorId: request.vendorId, role: "vendor", active: true, deletedAt: null }).limit(2).session(session).lean();
    if (users.length === 1) recipientId = String(users[0]!._id);
  }
  if (!recipientId || !await UserModel.exists({ _id: recipientId, role: recipientRole, active: true, deletedAt: null }).session(session)) return;
  const messageId = `vendor-payment-${lcDigest([request._id, kind])}`;
  await ChatNotificationModel.updateOne({ recipientId, messageId }, { $setOnInsert: {
    _id: `vendor-payment-alert-${lcDigest([messageId, recipientId])}`, recipientId, messageId, projectId: request.projectId,
    projectName: project.name, type: "vendor.payment.updated", actor: { id: actor.id, name: actor.name },
    excerpt: kind === "requested" ? "A vendor requested the next payment. Review the request in Finance vendor payments." : `Lisno Finance ${kind} your payment request.`,
    createdAt: at.toISOString(), readAt: null, vendorPayment: { requestId: request._id, vendorId: request.vendorId, recipientRole },
    email: { status: "disabled", attempts: 0 }
  } }, { upsert: true, session, runValidators: true });
}
