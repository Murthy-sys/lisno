import mongoose, { type ClientSession } from "mongoose";
import { z } from "zod";
import { ApiError } from "../middleware/errors.js";
import { AuthorizationCoordinationModel } from "../models/AuthorizationCoordination.js";
import { ClientDesignSignoffModel } from "../models/ClientDesignSignoff.js";
import { SalesFeedbackModel } from "../models/SalesFeedback.js";
import type { AuditService } from "./audit.service.js";
import type { PublicUser } from "./auth.service.js";
import { fenceSource, readDesignSignoff, readLinkedClientProject } from "./design-signoff.service.js";

const rating = z.number().int().min(1).max(5);
const answer = z.object({ signoffId: z.string().min(1).max(160), clarity: rating, knowledge: rating }).strict();

// A signed source remains authoritative even when the invitation cannot be delivered.
async function eligibility(actor: PublicUser, projectId: string, session?: ClientSession) {
  await readLinkedClientProject(actor, projectId, session);
  const view = await readDesignSignoff(projectId, session);
  const signoff = view.clientSignoff;
  if (!view.source || !signoff || signoff.signerId !== actor.id || signoff.sourceDigest !== view.source.sourceDigest) return null;
  const request = await ClientDesignSignoffModel.findOne({
    _id: signoff.id, projectId, signerId: actor.id, salesSurveyVersion: 1
  }).select("salesSurveyOwnerId").session(session ?? null).lean();
  return request ? { view, signoffId: signoff.id, ownerId: request.salesSurveyOwnerId ?? null } : null;
}

export async function readSalesFeedback(actor: PublicUser, projectId: string) {
  const current = await eligibility(actor, projectId);
  if (!current) return { status: "unavailable" };
  const saved = await SalesFeedbackModel.findById(projectId).select("clientId").lean();
  await readLinkedClientProject(actor, projectId);
  if (saved) return { status: saved.clientId === actor.id ? "submitted" : "unavailable" };
  return { status: "pending", signoffId: current.signoffId };
}

export async function submitSalesFeedback(actor: PublicUser, projectId: string, input: unknown, audit: AuditService) {
  const parsed = answer.safeParse(input);
  if (!parsed.success) throw new ApiError(400, "VALIDATION_ERROR", "Choose both ratings from 1 to 5.");
  const { clarity, knowledge, signoffId } = parsed.data;
  const duplicate = () => new ApiError(409, "SALES_FEEDBACK_SUBMITTED", "Feedback has already been submitted.");
  try {
    return await mongoose.connection.transaction(async session => {
      const submittedAt = new Date();
      await AuthorizationCoordinationModel.updateOne({ _id: "authorization" },
        { $inc: { revision: 1 }, $set: { updatedAt: submittedAt } }, { upsert: true, session });
      const current = await eligibility(actor, projectId, session);
      if (!current || current.signoffId !== signoffId)
        throw new ApiError(409, "SALES_FEEDBACK_UNAVAILABLE", "Refresh this project to check the current design.");
      if (await SalesFeedbackModel.exists({ _id: projectId }).session(session)) throw duplicate();
      await fenceSource(current.view, session);
      await SalesFeedbackModel.create([{ _id: projectId, projectId, signoffId, clientId: actor.id,
        ownerId: current.ownerId, clarity, knowledge, submittedAt }], { session });
      await audit.appendInMongoTransaction({ actorId: actor.id, action: "sales_feedback_submitted", entityType: "project",
        entityId: projectId, occurredAt: submittedAt.toISOString(), newValues: { signoffId } }, session);
      return { status: "submitted" };
    }, { readConcern: { level: "snapshot" }, writeConcern: { w: "majority" }, readPreference: "primary" });
  } catch (error) {
    if (error instanceof mongoose.mongo.MongoServerError && error.code === 11000 && error.keyValue?._id === projectId) throw duplicate();
    throw error;
  }
}
