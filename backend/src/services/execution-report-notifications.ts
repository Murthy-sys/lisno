import type { ClientSession } from "mongoose";
import { executionDigest, executionLocalDate } from "../domain/vendor-execution.js";
import { ExecutionNotificationModel } from "../models/ExecutionNotification.js";
import { UserModel } from "../models/User.js";
import { resolveProjectManagerAssignment } from "./project-manager-assignment.service.js";

type Row = Record<string, any>;
/** Report notices remain in-app; delivery is explicitly suppressed. */
export async function notifyExecutionReport(assignment: Row, action: string, reportId: string | undefined, completed: boolean, version: number, at: Date, timezone: string, session: ClientSession): Promise<void> {
  const kind = action === "report" && !completed ? "report_pending" : action === "approve_report" ? "report_approved" : action === "query_report" ? "report_queried" : action === "reply_report" ? "report_replied" : null;
  if (!kind || !reportId) return;
  let recipientId: string | null = null;
  if (["report_pending", "report_replied"].includes(kind)) {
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
  const item = { assignmentId: String(assignment._id), reportId, reasons: [kind] };
  if (existing) {
    await ExecutionNotificationModel.updateOne({ _id: existing._id }, { $addToSet: { semanticKeys: eventKey },
      $set: { readAt: null, updatedAt: at, deliveryStatus: "suppressed", items: [...existing.items.filter((row: Row) => row.assignmentId !== assignment._id || row.reportId !== reportId), item] } }, { session });
  } else {
    await ExecutionNotificationModel.create([{ _id: `execution-notice:${executionDigest(key)}`, ...key,
      vendorId: ["report_pending", "report_replied"].includes(kind) ? null : assignment.vendorId, timezone, items: [item], semanticKeys: [eventKey],
      createdAt: at, updatedAt: at, readAt: null, deliveryStatus: "suppressed", attempts: 0, nextAttemptAt: at,
      expiresAt: new Date(at.getTime() + 90 * 86_400_000) }], { session });
  }
}
