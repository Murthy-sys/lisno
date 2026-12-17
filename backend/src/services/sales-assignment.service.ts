import { createHash } from "node:crypto";
import mongoose from "mongoose";
import { z } from "zod";
import { ApiError } from "../middleware/errors.js";
import { AuditEventModel } from "../models/AuditEvent.js";
import { ProjectModel } from "../models/Project.js";
import { LeadModel } from "../models/Lead.js";
import { EstimateModel } from "../models/Estimate.js";
import { ProjectWorkflowTaskModel } from "../models/ProjectWorkflowTask.js";
import { TaskModel } from "../models/Task.js";
import { UserModel } from "../models/User.js";
import { createMongoRepository } from "../repositories/mongo.js";
import type { PublicUser } from "./auth.service.js";

const id = z.string().trim().min(1).max(128);
export const salesAssignmentSchema = z.object({
  expectedOwnerId: id.nullable(), ownerId: id, leadId: id,
  reason: z.string().trim().min(1).max(500),
  commandId: z.string().uuid(), confirmed: z.literal(true)
}).strict();

function conflict(): never {
  throw new ApiError(409, "SALES_ASSIGNMENT_CONFLICT", "The project or Sales assignment has changed. Refresh the project and check its linked lead and estimate.");
}

export async function assignSales(actor: PublicUser, projectId: string, input: z.infer<typeof salesAssignmentSchema>) {
  if (actor.role !== "super_admin") throw new ApiError(403, "FORBIDDEN", "Only Super Admin can change Sales ownership.");
  const { ownerId, leadId, expectedOwnerId, reason, commandId } = salesAssignmentSchema.parse(input);
  const eventId = "sales-assignment-" + createHash("sha256").update(JSON.stringify([actor.id,commandId])).digest("hex");
  return mongoose.connection.transaction(async session => {
    await createMongoRepository(session).coordinateAuthorizationMutation();
    if (!await UserModel.exists({ _id:actor.id, role:"super_admin", active:true, deletedAt:null }).session(session))
      throw new ApiError(403, "FORBIDDEN", "Active Super Admin required.");
    const prior = await AuditEventModel.findById(eventId).session(session).lean();
    if (prior) {
      if (prior.entityId !== leadId || prior.newValues.projectId !== projectId || prior.newValues.ownerId !== ownerId ||
          prior.oldValues.ownerId !== expectedOwnerId || prior.reason !== reason) conflict();
      return { projectId, leadId, ownerId, commandId };
    }
    if (ownerId === expectedOwnerId || !await UserModel.exists({ _id:ownerId, role:"estimator_sales", active:true, deletedAt:null }).session(session))
      throw new ApiError(400, "INVALID_SALES_OWNER", "Select a different active Sales user.");
    const project = await ProjectModel.findOne({ _id:projectId, assignedEstimatorId:expectedOwnerId,
      status: { $in:["planning","active","on_hold"] } }).session(session).lean();
    if (!project) conflict();
    const leads = await LeadModel.find({ projectId }).limit(2).session(session).lean();
    if (leads.length !== 1 || leads[0]!._id !== leadId || (leads[0]!.ownerId ?? null) !== expectedOwnerId) conflict();
    const estimates = await EstimateModel.find({ $or:[{ projectId },{ leadId }] }).limit(2).session(session).lean();
    const estimate = estimates[0];
    if (estimates.length > 1 || (estimate && (estimate.projectId !== projectId || estimate.leadId !== leadId ||
        estimate.ownerId !== expectedOwnerId))) conflict();
    const pending = { projectId, assigneeRole:"estimator_sales", status:{ $in:["open","in_progress"] } };
    if (await ProjectWorkflowTaskModel.exists({ ...pending, assigneeUserId:{ $nin:[null,expectedOwnerId] } }).session(session)) conflict();

    const now = new Date();
    await ProjectModel.updateOne({ _id:projectId }, { $set:{ assignedEstimatorId:ownerId } }, { session });
    await LeadModel.updateOne({ _id:leadId }, { $set:{ ownerId } }, { session });
    if (estimate) await EstimateModel.updateOne({ _id:estimate._id }, { $set:{ ownerId } }, { session });
    await ProjectWorkflowTaskModel.updateMany(pending, { $set:{ assigneeUserId:ownerId }, $inc:{ version:1 } }, { session });
    if (expectedOwnerId) await TaskModel.updateMany({ projectId, ownerId:expectedOwnerId, status:{ $ne:"completed" } },
      { $set:{ ownerId } }, { session });
    // The immutable event doubles as the command receipt. Preserve all prior action and approval actors.
    await AuditEventModel.create([{ _id:eventId, action:"lead_updated", actorId:actor.id, entityType:"lead",
      entityId:leadId, occurredAt:now, reason, oldValues:{ ownerId:expectedOwnerId },
      newValues:{ ownerId, projectId, assignmentKey:eventId } }], { session });
    return { projectId, leadId, ownerId, commandId };
  });
}
