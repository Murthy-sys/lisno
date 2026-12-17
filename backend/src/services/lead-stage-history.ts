import { randomUUID } from "node:crypto";
import type mongoose from "mongoose";

import { LEAD_STAGES, type LeadStageKey, type LeadStageTransitionSource } from "../contracts/lead-follow-up.js";
import { LeadStageTransitionModel } from "../models/LeadStageTransition.js";
import { createMongoRepository } from "../repositories/mongo.js";
import { createAuditService } from "./audit.service.js";
import { recalculateLeadHealth } from "./lead-health.service.js";

export async function refreshWorkflowHealth(session: mongoose.ClientSession, leadId: string, actorId: string, now: Date) {
  const tx = createMongoRepository(session);
  await recalculateLeadHealth({ tx, audit: createAuditService(tx), leadId, actorId, now });
}

/**
 * Stage-history writes for a workflow (non-follow-up) lead stage update.
 * `previousStage` must come from a read of the lead inside the same transaction as the update.
 * Returns the extra `$set` fields for that update; appends one transition only when the stage changes.
 * Refresh health after the lead write in this transaction.
 */
export async function recordWorkflowLeadStage(input: {
  leadId: string;
  salesOwnerId: string | null;
  previousStage: unknown;
  toStage: LeadStageKey;
  occurredAt: Date;
  actorId: string;
  source: LeadStageTransitionSource;
  session: mongoose.ClientSession;
}): Promise<{ nextActionSource: "workflow"; stageEnteredAt?: Date }> {
  if (input.previousStage === input.toStage) return { nextActionSource: "workflow" };
  await LeadStageTransitionModel.create([{
    _id: `lead-stage-${randomUUID()}`,
    leadId: input.leadId,
    // A stored stage outside the current list cannot be recorded as a stage; it must not block the workflow write.
    fromStage: (LEAD_STAGES as readonly unknown[]).includes(input.previousStage) ? input.previousStage : null,
    toStage: input.toStage,
    occurredAt: input.occurredAt,
    actorId: input.actorId,
    salesOwnerId: input.salesOwnerId,
    source: input.source,
    activityId: null
  }], { session: input.session });
  return { nextActionSource: "workflow", stageEnteredAt: input.occurredAt };
}
