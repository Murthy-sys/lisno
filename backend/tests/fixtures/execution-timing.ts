import { createExecutionTimingSnapshot } from "../../src/domain/execution-timing.js";
import { defaultWorkflowTimelines } from "../../src/contracts/workflow-timelines.js";
import { executionPriorityCutoff } from "../../src/domain/execution-priority-deadline.js";
import { executionDigest } from "../../src/domain/vendor-execution.js";
import { ExecutionPriorityDeadlineModel } from "../../src/models/ExecutionPriorityDeadline.js";
import { ProjectModel } from "../../src/models/Project.js";

export const acknowledgementChecklist = { version: 1, scopeReviewed: true, requirementsReviewed: true, resourcesPlanned: true } as const;
export async function fixtureExecutionTiming(at: Date, projectId = "project-a", estimateId = "estimate-a", sourceKey = "source-a") {
  const executionTiming = createExecutionTimingSnapshot({ estimateId, estimateVersion: 2, estimateReviewRoundId: "estimate-round-a",
    lineItems: [{ included: true, amountPaise: 100000 }], configuration: defaultWorkflowTimelines(), timezone: "Asia/Kolkata", policyVersion: 0,
    startedAt: at.toISOString(), createdAt: at.toISOString(), createdById: "admin" });
  await ProjectModel.updateOne({ _id: projectId }, { $set: { actualStartAt: at, plannedEndAt: new Date("2026-12-31T00:00:00Z"), executionTiming } });
  await ExecutionPriorityDeadlineModel.create({ _id: executionDigest([projectId, estimateId, sourceKey]), projectId, estimateId,
    sourceLineItemKey: sourceKey, mainLineId: "main-line-a", itemName: "Approved work", roomName: "Living", quantityMilliUnits: 12500,
    uomId: "sqm", priority: "p3", timezone: "Asia/Kolkata", startedAt: at, originalDueAt: executionPriorityCutoff(at, "p3", "Asia/Kolkata") });
}

/** Initialize historical test projects from their actual approved source, not guessed amounts. */
export async function fixtureApprovedExecutionTiming(input: { at: Date; projectId: string; estimateId: string;
  estimateVersion: number; estimateReviewRoundId: string; sourceLineItemKey: string; actorId: string }) {
  const { EstimateClientReviewRoundModel } = await import("../../src/models/EstimateClientReviewRound.js");
  const project = (await ProjectModel.findById(input.projectId).lean())!;
  const round = (await EstimateClientReviewRoundModel.findById(input.estimateReviewRoundId).lean())!;
  const startedAt = new Date(project.actualStartAt ?? input.at);
  const executionTiming = project.executionTiming ?? createExecutionTimingSnapshot({
    estimateId: input.estimateId, estimateVersion: input.estimateVersion, estimateReviewRoundId: input.estimateReviewRoundId,
    lineItems: round.estimateSnapshot.lineItems, configuration: defaultWorkflowTimelines(), timezone: "Asia/Kolkata", policyVersion: 0,
    startedAt: startedAt.toISOString(), createdAt: startedAt.toISOString(), createdById: input.actorId
  });
  await ProjectModel.updateOne({ _id: input.projectId }, { $set: { actualStartAt: startedAt, executionTiming,
    ...(!project.plannedEndAt ? { plannedEndAt: new Date(startedAt.getTime() + 90 * 86_400_000) } : {}) } });
  const source = round.estimateSnapshot.lineItems.find((line: { id?: string }) => line.id === input.sourceLineItemKey)!;
  const originalDueAt = executionPriorityCutoff(startedAt, "p3", executionTiming.timezone);
  await ExecutionPriorityDeadlineModel.updateOne({ _id: executionDigest([input.projectId, input.estimateId, input.sourceLineItemKey]) },
    { $setOnInsert: { projectId: input.projectId, estimateId: input.estimateId, sourceLineItemKey: input.sourceLineItemKey,
      mainLineId: source.mainLineId ?? `fixture-main-line:${input.sourceLineItemKey}`, itemName: source.mainLineName ?? source.specification ?? "Approved work",
      roomName: source.roomName ?? "", priority: "p3", startedAt, originalDueAt, timezone: executionTiming.timezone } }, { upsert: true });
  return { originalDueAt, timezone: executionTiming.timezone };
}
