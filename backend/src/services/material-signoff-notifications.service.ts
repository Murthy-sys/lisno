import type { ClientSession } from "mongoose";
import { designSignoffDigest } from "../domain/design-signoff.js";
import { ChatNotificationModel } from "../models/ChatNotification.js";
import type { MaterialSignoffNotification } from "./material-signoff.service.js";

const messages: Partial<Record<MaterialSignoffNotification["action"], string>> = {
  submit_requirements: "The Designer submitted a handover checklist for Procurement.",
  submit_checklist: "The Designer submitted a handover checklist for Procurement.",
  acknowledge_checklist: "Procurement acknowledged the Designer handover checklist.",
  submit_review: "Procurement submitted a material feasibility response.",
  decide: "The Designer recorded a decision on a material proposal.",
  request_clarification: "A material sign-off item needs clarification.",
  withdraw: "A material sign-off item was withdrawn."
};

export async function notifyMaterialSignoff(event: MaterialSignoffNotification, session: ClientSession) {
  const excerpt = messages[event.action];
  if (!excerpt) return;
  const messageId = `material-signoff-${designSignoffDigest([event.projectId, event.actor.id, event.idempotencyKey, event.version])}`;
  await ChatNotificationModel.updateOne({ recipientId: event.recipientId, messageId }, { $setOnInsert: {
    _id: `material-alert-${designSignoffDigest([messageId, event.recipientId])}`, recipientId: event.recipientId,
    messageId, projectId: event.projectId, projectName: event.projectName ?? "Project",
    type: "material.signoff.updated", actor: { id: event.actor.id, name: event.actor.name },
    materialSignoffRole: event.recipientRole, excerpt, createdAt: event.occurredAt, readAt: null,
    email: { status: "disabled", attempts: 0 }
  } }, { session, upsert: true, runValidators: true });
}
