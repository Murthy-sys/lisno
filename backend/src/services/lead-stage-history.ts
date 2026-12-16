import { randomUUID } from "node:crypto";
import type mongoose from "mongoose";

import { LEAD_STAGES, type LeadStageKey, type LeadStageTransitionSource } from "../contracts/lead-follow-up.js";
import { LeadStageTransitionModel } from "../models/LeadStageTransition.js";
import { isScoredLeadStage } from "../domain/lead-health.js";

/**
 * Stage-history writes for a workflow (non-follow-up) lead stage update.
 * `previousStage` must come from a read of the lead inside the same transaction as the update.
 * Returns the extra `$set` fields for that update; appends one transition only when the stage changes,
 * and clears the stored health score when the new stage carries none.
 */
export async function recordWorkflowLeadStage(input: {
  leadId: string;
  previousStage: unknown;
  toStage: LeadStageKey;
  occurredAt: Date;
  actorId: string;
  source: LeadStageTransitionSource;
  session: mongoose.ClientSession;
}): Promise<{ nextActionSource: "workflow"; stageEnteredAt?: Date; health?: null }> {
  if (input.previousStage === input.toStage) return { nextActionSource: "workflow" };
  await LeadStageTransitionModel.create([{
    _id: `lead-stage-${randomUUID()}`,
    leadId: input.leadId,
    // A stored stage outside the current list cannot be recorded as a stage; it must not block the workflow write.
    fromStage: (LEAD_STAGES as readonly unknown[]).includes(input.previousStage) ? input.previousStage : null,
    toStage: input.toStage,
    occurredAt: input.occurredAt,
    actorId: input.actorId,
    source: input.source,
    activityId: null
  }], { session: input.session });
  // A lead leaving the scored stages (Won here) must not keep a score. A move into a scored stage is rescored by the
  // next lead write or the daily health run: these workflow transactions do not carry the reads a recalculation needs.
  return { nextActionSource: "workflow", stageEnteredAt: input.occurredAt, ...(isScoredLeadStage(input.toStage) ? {} : { health: null }) };
}
