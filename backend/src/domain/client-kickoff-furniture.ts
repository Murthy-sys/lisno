import { FURNITURE_VISIT_FEE_PAISE } from "../contracts/furniture-visit-fee.js";
import { z } from "zod";
import type { DesignWorkflowHistoryEvent, DesignWorkflowState, WorkflowRoom } from "./design-workflow-state.js";

export const furnitureMeasurementsSchema = z.object({ measurementType: z.literal("dimensions").optional(), length: z.number().finite().positive(), width: z.number().finite().positive(), height: z.number().finite().positive().optional() });
export const furnitureCountSchema = z.object({ measurementType: z.literal("count"), quantity: z.number().finite().int().positive().max(Number.MAX_SAFE_INTEGER) });
export const estimateItemIdSchema = z.string().min(1).max(500).refine((value) => value === value.trim());
const furnitureStoredIdentity = { id: estimateItemIdSchema, estimateItemId: estimateItemIdSchema.optional(), name: z.string().min(1), unit: z.string().min(1).max(64), uomId: z.string().min(1).max(128).optional(), uomName: z.string().min(1).max(240).optional() };
export const furnitureStoredItemSchema = z.union([furnitureMeasurementsSchema.extend(furnitureStoredIdentity).strict(), furnitureCountSchema.extend(furnitureStoredIdentity).strict()]).refine(item => Boolean(item.uomId) === Boolean(item.uomName));
export const furnitureStoredSubmissionSchema = z.object({ rooms: z.array(z.object({ roomId: z.string().min(1), items: z.array(furnitureStoredItemSchema).min(1) }).strict()).min(1).max(100) }).strict();
export const personalFurnitureStoredSubmissionSchema = furnitureStoredSubmissionSchema.extend({
  requestEventId: z.string().min(1).optional(), responseEventId: z.string().min(1),
  provenance: z.enum(["client_self", "designer_assisted"]), confirmed: z.literal(true).optional()
}).strict();
export const furnitureReviewSchema = z.object({ submissions: z.array(z.object({ roomId: z.string().min(1), submissionEventId: z.string().min(1) }).strict()).min(1).max(100) }).strict();

export function validClientFurnitureChoice(state: DesignWorkflowState, stageId: string): boolean {
  const stage = state.stages.existing_furniture_dimensions;
  const request = stage?.clientFurnitureRequest;
  if (!stage || !request || !Array.isArray(request.roomIds) || (request.assistanceFeePaise !== null && (request.assistanceFeePaise !== FURNITURE_VISIT_FEE_PAISE || request.hasFurniture !== true || request.needsAssistance !== true))) return false;
  let originalRooms: unknown;
  if (request.requestEventId !== undefined) {
    const events = state.history.filter(event => event.id === request.requestEventId && event.action === "furniture_request" &&
      event.stageId === stageId && event.actorRole === "designer" && event.actorId === request.requestedById &&
      event.at === request.requestedAt && !event.onBehalfOfClient);
    if (events.length !== 1 || !Array.isArray(events[0]!.data?.roomIds)) return false;
    originalRooms = events[0]!.data!.roomIds;
  } else if (request.requestedAt !== undefined || request.requestedById !== undefined) return false;

  if (request.hasFurniture === null) return !request.responseEventId && !stage.acceptedAt;
  const decisions = state.history.filter(event => event.id === request.responseEventId &&
    (event.action === "furniture_choice" || event.action === "furniture_scope_review" && event.data?.mode === "update_details") &&
    event.stageId === stageId && event.actorRole === "client" && event.actorId === request.respondedById &&
    event.at === request.respondedAt && !event.onBehalfOfClient);
  if (decisions.length !== 1 || !request.respondedAt || !stage.rooms || stage.acceptedAt !== request.respondedAt ||
      stage.noExistingFurniture !== !request.hasFurniture) return false;
  const data = decisions[0]!.data;
  const separateFeeEvent = request.assistanceFeeEventId && state.history.find(event =>
    event.id === request.assistanceFeeEventId && event.action === "furniture_fee_confirm" &&
    event.stageId === stageId && event.actorRole === "client" && event.actorId === request.respondedById &&
    !event.onBehalfOfClient && event.data?.responseEventId === request.responseEventId &&
    event.data?.assistanceFeePaise === FURNITURE_VISIT_FEE_PAISE);
  if (request.assistanceFeeEventId && !separateFeeEvent) return false;
  const roomIds = request.roomIds;
  const requiredIds = new Set(roomIds);
  return Boolean(data && data.requestEventId === request.requestEventId && data.hasFurniture === request.hasFurniture &&
    (separateFeeEvent ? FURNITURE_VISIT_FEE_PAISE : data.assistanceFeePaise ?? null) === request.assistanceFeePaise &&
    (!request.hasFurniture || data.needsAssistance === request.needsAssistance) &&
    JSON.stringify(data.roomIds ?? originalRooms) === JSON.stringify(roomIds) &&
    requiredIds.size === roomIds.length && (!request.hasFurniture || roomIds.length > 0) &&
    roomIds.every(id => stage.rooms!.some(room => room.id === id)) &&
    stage.rooms.every(room => room.required === Boolean(request.hasFurniture && requiredIds.has(room.id))));
}

export function currentClientFurnitureSubmission(state: DesignWorkflowState, stageId: string, room: WorkflowRoom): DesignWorkflowHistoryEvent | undefined {
  const dimensions = room.dimensions;
  if (!dimensions) return undefined;
  const matches = state.history.filter(event => event.id === dimensions.submissionEventId);
  const event = matches.length === 1 ? matches[0] : undefined;
  const request = state.stages.existing_furniture_dimensions?.clientFurnitureRequest;
  if (!request || !event || event.action !== "furniture_upload" || event.stageId !== stageId || event.at !== dimensions.submittedAt ||
    event.actorId !== dimensions.submittedById || event.onBehalfOfClient || !validClientFurnitureChoice(state, stageId)) return undefined;
  const parsed = personalFurnitureStoredSubmissionSchema.safeParse(event.data);
  if (!parsed.success || parsed.data.requestEventId !== request.requestEventId || parsed.data.provenance !== dimensions.provenance) return undefined;
  if (parsed.data.responseEventId !== request.responseEventId) {
    const review = state.history.find(candidate => candidate.id === request.responseEventId && candidate.action === "furniture_scope_review" &&
      candidate.stageId === stageId && candidate.actorRole === "client" && candidate.actorId === request.respondedById &&
      !candidate.onBehalfOfClient && candidate.data?.mode === "update_details");
    const retained = review?.data?.retainedMeasurements;
    if (!Array.isArray(retained) || !retained.some(entry => entry?.roomId === room.id &&
      entry.submissionEventId === event.id && entry.responseEventId === parsed.data.responseEventId)) return undefined;
  }
  if (parsed.data.provenance === "client_self" ? event.actorRole !== "client" || parsed.data.confirmed !== true || request.needsAssistance !== false
    : event.actorRole !== "designer" || !event.proof || request.needsAssistance !== true) return undefined;
  const items = z.array(furnitureStoredItemSchema).safeParse(dimensions.items);
  const entries = parsed.data.rooms.filter(entry => entry.roomId === room.id);
  if (dimensions.status === "approved") {
    if (!dimensions.clientConfirmedAt || dimensions.reviewedAt !== dimensions.clientConfirmedAt) return undefined;
    if (dimensions.provenance === "client_self") {
      if (dimensions.clientConfirmedAt !== event.at || event.actorId !== request.respondedById) return undefined;
    } else {
      const confirmations = state.history.filter(review => review.action === "furniture_dimensions_approve" && review.stageId === stageId &&
        review.actorRole === "client" && !review.onBehalfOfClient && review.at === dimensions.clientConfirmedAt &&
        furnitureReviewSchema.safeParse(review.data).success && furnitureReviewSchema.parse(review.data).submissions.some(item =>
          item.roomId === room.id && item.submissionEventId === event.id));
      if (confirmations.length !== 1) return undefined;
    }
  }
  return entries.length === 1 && items.success && JSON.stringify(entries[0].items) === JSON.stringify(items.data) ? event : undefined;
}

export function workflowKickoffFurnitureBlocker(state: DesignWorkflowState, furnitureStageId?: string): string | null {
  if (state.estimationWorkflowVersion !== 3) return null;
  const stage = state.stages.existing_furniture_dimensions;
  if (!stage?.acceptedAt || stage.clientFurnitureRequest?.hasFurniture == null) return "Confirm whether you have existing furniture before completing Client kickoff.";
  if (!furnitureStageId || !validClientFurnitureChoice(state, furnitureStageId)) return "Review the existing furniture confirmation before completing Client kickoff.";
  if (!stage.clientFurnitureRequest.hasFurniture) return null;
  return stage.rooms!.some(room => room.required && (room.dimensions?.status !== "approved" || !currentClientFurnitureSubmission(state, furnitureStageId, room)))
    ? "Confirm dimensions for all selected rooms before completing Client kickoff." : null;
}
