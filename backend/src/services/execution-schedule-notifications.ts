import type { ClientSession } from "mongoose";
import { executionDigest, executionLocalDate } from "../domain/vendor-execution.js";
import { ExecutionNotificationModel } from "../models/ExecutionNotification.js";
import { UserModel } from "../models/User.js";
import { resolveProjectManagerAssignment } from "./project-manager-assignment.service.js";

type Row = Record<string, any>;
/** Schedule notices use the existing daily in-app feed, never the email dispatcher. */
export async function notifyExecutionSchedule(assignment: Row, action: string, version: number, at: Date, timezone: string, session: ClientSession): Promise<void> {
  const kind = action === "acknowledge" || action === "propose_schedule" ? "schedule_proposed"
    : action === "confirm_schedule" ? "schedule_approved" : action === "request_schedule_revision" ? "schedule_revision_requested" : null;
  if (!kind) return;
  let recipientId: string | null = null;
  if (kind === "schedule_proposed") {
    const manager = await resolveProjectManagerAssignment(assignment.projectId, session);
    recipientId = manager.state === "assigned" ? manager.ownerId : null;
  } else {
    const users = await UserModel.find({ vendorId: assignment.vendorId, role: "vendor", active: true, deletedAt: null }).limit(2).session(session).lean();
    if (users.length === 1) recipientId = String(users[0]!._id);
  }
  if (!recipientId) return;
  const localDate = executionLocalDate(at, timezone);
  const key = { recipientId, projectId: assignment.projectId, localDate, kind };
  const existing = await ExecutionNotificationModel.findOne(key).session(session).lean() as Row | null;
  const eventKey = `${assignment._id}:${version}`;
  if (existing?.semanticKeys?.includes(eventKey)) return;
  const item = { assignmentId: String(assignment._id), reasons: [kind] };
  if (existing) {
    await ExecutionNotificationModel.updateOne({ _id: existing._id }, { $addToSet: { semanticKeys: eventKey },
      $set: { readAt: null, updatedAt: at, deliveryStatus: "suppressed", items: [...existing.items.filter((row: Row) => row.assignmentId !== assignment._id), item] } }, { session });
  } else {
    await ExecutionNotificationModel.create([{ _id: `execution-notice:${executionDigest(key)}`, ...key,
      vendorId: kind === "schedule_proposed" ? null : assignment.vendorId, timezone, items: [item], semanticKeys: [eventKey],
      createdAt: at, updatedAt: at, readAt: null, deliveryStatus: "suppressed", attempts: 0, nextAttemptAt: at,
      expiresAt: new Date(at.getTime() + 90 * 86_400_000) }], { session });
  }
}
