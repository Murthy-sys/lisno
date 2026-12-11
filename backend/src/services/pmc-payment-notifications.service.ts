import { PmcPaymentRequestModel } from "../models/PmcPaymentRequest.js";
import type { ClientSession } from "mongoose";
import { lcDigest } from "../domain/procurement-lifecycle.js";
import { ChatNotificationModel } from "../models/ChatNotification.js";
import { ProjectModel } from "../models/Project.js";
import { ProjectWorkflowTaskModel } from "../models/ProjectWorkflowTask.js";
import { UserModel } from "../models/User.js";

interface PmcTransition {
  kind: "requested" | "submitted" | "acknowledged" | "approved" | "rejected";
  request: { _id: string; projectId: string; clientId: string; vendorId: string; version?: number };
  receipt?: { _id: string };
  actor: { id: string; name: string };
  occurredAt: string;
}
/** In-app delivery only. Transition identity is stable across transaction retries. */
export async function notifyPmcPaymentTransition(session: ClientSession, event: PmcTransition) {
  const { request } = event;
  const project = await ProjectModel.findById(request.projectId).select({ name: 1, clientId: 1 }).session(session).lean();
  if (!project) return;
  const recipients: Array<{ id: string; role: "client" | "vendor" | "procurement" }> = [];
  if ((event.kind === "requested" || event.kind === "acknowledged") && project.clientId === request.clientId) recipients.push({ id: request.clientId, role: "client" });
  const vendorOriginDecision = ["approved", "rejected"].includes(event.kind) && Boolean(await PmcPaymentRequestModel.exists({ _id: request._id, projectId: request.projectId, origin: "vendor" }).session(session));
  if (event.kind === "submitted" || vendorOriginDecision) {
    const users = await UserModel.find({ vendorId: request.vendorId, role: "vendor", active: true, deletedAt: null }).select({ _id: 1 }).limit(2).session(session).lean();
    if (users.length === 1) recipients.push({ id: String(users[0]!._id), role: "vendor" });
  }
  if (["acknowledged", "approved", "rejected"].includes(event.kind)) {
    const tasks = await ProjectWorkflowTaskModel.find({ projectId: request.projectId, kind: "procurement", assigneeRole: "procurement", supersededAt: null }).select({ assigneeUserId: 1 }).limit(2).session(session).lean();
    if (tasks.length === 1 && tasks[0]!.assigneeUserId) recipients.push({ id: String(tasks[0]!.assigneeUserId), role: "procurement" });
  }
  const excerpt = event.kind === "requested" ? "A PMC vendor payment needs your approval. Review the request before paying the vendor."
    : event.kind === "submitted" ? "The client submitted a payment receipt. Acknowledge receipt of the payment."
    : event.kind === "approved" ? "The client approved the PMC vendor payment request."
    : event.kind === "rejected" ? "The client rejected the PMC vendor payment request."
    : "The vendor acknowledged the client's payment.";
  const messageId = `pmc-payment-${lcDigest([event.kind, request._id, event.receipt?._id ?? null])}`;
  for (const recipient of recipients) {
    if (!await UserModel.exists({ _id: recipient.id, role: recipient.role, active: true, deletedAt: null }).session(session)) continue;
    await ChatNotificationModel.updateOne({ recipientId: recipient.id, messageId }, { $setOnInsert: {
      _id: `pmc-alert-${lcDigest([messageId, recipient.id])}`, recipientId: recipient.id, messageId,
      projectId: request.projectId, projectName: project.name, type: "pmc.payment.updated",
      actor: event.actor, excerpt, createdAt: event.occurredAt, readAt: null,
      pmcPayment: { requestId: request._id, vendorId: request.vendorId, recipientRole: recipient.role },
      email: { status: "disabled", attempts: 0 }
    } }, { session, upsert: true, runValidators: true });
  }
}
