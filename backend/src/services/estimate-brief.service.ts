import mongoose, { type ClientSession } from "mongoose";
import { ESTIMATE_BRIEF_TEXT_FIELDS, type EstimateBrief, type EstimateBriefFields, type UpdateEstimateBrief } from "../contracts/estimate-brief.js";
import { customCostDigest } from "../domain/estimate-custom-costing.js";
import { ApiError } from "../middleware/errors.js";
import { EstimateModel } from "../models/Estimate.js";
import { EstimateBriefModel } from "../models/EstimateBrief.js";
import { EstimateRequirementModel } from "../models/EstimateRequirement.js";
import { LeadModel, LEAD_FLOOR_PLAN_INTERNAL_SELECT } from "../models/Lead.js";
import { ProjectModel } from "../models/Project.js";
import { createMongoRepository } from "../repositories/mongo.js";
import { createAuditService } from "./audit.service.js";
import type { PublicUser } from "./auth.service.js";
import { assertEstimateEditable, fenceCollaborativeEstimate, requireEstimateStaffActor } from "./estimate-collaboration-policy.service.js";
import { hasUnreleasedDesignerDraft } from "./estimate-designer-draft-visibility.js";
import { requireSalesEstimateRevisionRequest } from "./sales-estimate-revision.service.js";

type Row = Record<string, any>;
const missing = () => new ApiError(404, "ESTIMATE_NOT_FOUND", "Estimate not found.");
const stale = () => new ApiError(409, "ESTIMATE_BRIEF_STALE", "The brief or estimate inputs changed. Refresh the estimate and review the latest brief.");
const text = (source?: Row | null) => Object.fromEntries(ESTIMATE_BRIEF_TEXT_FIELDS.map(key => [key, source?.[key] ?? ""])) as EstimateBriefFields;

function savedRooms(estimate: Row, revision: Row | null): EstimateBrief["rooms"] {
  const previous = new Map<string, Row>((revision?.rooms ?? []).map((room: Row) => [room.roomId, room]));
  const unique = new Set<string>();
  return (estimate.rooms ?? []).map((room: Row) => {
    if (!room.id || typeof room.id !== "string" || unique.has(room.id)) {
      throw new ApiError(409, "ESTIMATE_BRIEF_ROOMS_INVALID", "Save unique rooms in estimate setup before editing the brief.");
    }
    unique.add(room.id);
    const saved = previous.get(room.id);
    const typeId = room.typeId ?? null;
    return { roomId: room.id, roomName: room.label ?? room.name ?? room.id, typeId,
      ...text(saved?.typeId === typeId ? saved : null) };
  });
}

/** One access and source check for the editor, generation and applying a reviewed draft. */
export async function readEstimateDraftContext(actor: PublicUser, estimateId: string, session?: ClientSession):
  Promise<{ estimate: Row; lead: Row; brief: EstimateBrief }> {
  if (actor.role !== "estimator_sales") throw new ApiError(403, "FORBIDDEN", "Only the assigned Sales person can edit this estimate brief.");
  const estimate: Row | null = await EstimateModel.findById(estimateId).select("+designerDraftContext +salesRevisionRequest").session(session ?? null).lean();
  if (!estimate || hasUnreleasedDesignerDraft(estimate)) throw missing();
  await requireEstimateStaffActor(actor.id, estimate, session, actor.role);
  assertEstimateEditable(estimate);
  const project: Row | null = estimate.projectId ? await ProjectModel.findById(estimate.projectId)
    .select("assignedEstimatorId status estimationWorkflowVersion estimateRequirementsVersion primaryDesignerId").session(session ?? null).lean() : null;
  if (estimate.projectId && (!project || project.assignedEstimatorId !== actor.id)) throw missing();
  if (project?.status === "completed") throw new ApiError(409, "ESTIMATE_LOCKED", "This project is complete.");
  if (estimate.estimation && project?.estimateRequirementsVersion !== estimate.estimation.requirementsVersion) throw stale();
  if (estimate.estimation?.workflowVersion === 3 && estimate.estimation.phase === "post" && estimate.estimation.preApproval)
    requireSalesEstimateRevisionRequest(estimate, project, actor.id);

  const source: Row | null = await LeadModel.findOne({ _id: estimate.leadId, ownerId: actor.id, projectId: estimate.projectId ?? null })
    .select(LEAD_FLOOR_PLAN_INTERNAL_SELECT).session(session ?? null).lean();
  if (!source) throw missing();
  if (source.stage === "lost") throw new ApiError(409, "ESTIMATE_LEAD_LOST", "Reopen the Lost lead before changing its estimate.");
  const revision: Row | null = await EstimateBriefModel.findOne({ estimateId, leadId: estimate.leadId })
    .sort({ version: -1 }).session(session ?? null).lean();
  const requests = project ? await EstimateRequirementModel.find({
    projectId: estimate.projectId, estimateId: { $in: [estimateId, null] }, status: { $in: ["open", "included"] }
  }).select("version roomId mainBasketId mainLineId text status").sort({ _id: 1 }).session(session ?? null).lean() : [];
  const clientRequests = requests.map((r: Row) => ({ id: String(r._id), version: r.version, roomId: r.roomId ?? null,
    mainBasketId: r.mainBasketId, mainLineId: r.mainLineId ?? null, text: r.text, status: r.status }));
  const { floorPlan: file, ...lead } = source;
  const floorPlan = file ? { fileName: file.fileName, mimeType: file.mimeType, sizeBytes: file.sizeBytes,
    uploadedAt: new Date(file.uploadedAt).toISOString() } : null;
  const budget = { budgetBand: lead.budgetBand ?? null, budgetMin: lead.budgetMin ?? null, budgetMax: lead.budgetMax ?? null };
  const tiers = [...new Set<string>((estimate.lineItems ?? []).filter((line: Row) => line.included && line.modeTier)
    .map((line: Row) => line.modeTier))];
  const version = revision?.version ?? 0;
  const scopeFingerprint = customCostDigest({ estimateId, leadId: estimate.leadId, projectId: estimate.projectId, ownerId: actor.id,
    estimateVersion: estimate.version, version, rooms: estimate.rooms, selected: estimate.selectedMainBasketIds, tiers, clientRequests,
    budget, floorPlan, storageReference: file?.storageKey, requirementsVersion: project?.estimateRequirementsVersion });
  const brief: EstimateBrief = { estimateId, version, estimateVersion: estimate.version, scopeFingerprint, ...text(revision),
    rooms: savedRooms(estimate, revision), updatedBy: revision?.updatedBy ?? null, updatedAt: revision?.updatedAt.toISOString() ?? null,
    tiers, clientRequests, floorPlan, ...budget };
  return { estimate, lead: { ...lead, floorPlan }, brief };
}

async function save(actor: PublicUser, estimateId: string, input: UpdateEstimateBrief): Promise<EstimateBrief> {
  const session = await mongoose.startSession();
  try {
    return await session.withTransaction(async () => {
      const repository = createMongoRepository(session);
      await repository.coordinateAuthorizationMutation();
      const { estimate, brief } = await readEstimateDraftContext(actor, estimateId, session);
      if (brief.version !== input.expectedVersion || brief.estimateVersion !== input.expectedEstimateVersion ||
          brief.scopeFingerprint !== input.scopeFingerprint) throw stale();
      const submitted = new Map(input.rooms.map(room => [room.roomId, room]));
      if (input.rooms.length !== brief.rooms.length || brief.rooms.some(room => !submitted.has(room.roomId))) throw stale();
      await fenceCollaborativeEstimate(estimate, session);
      const lock = await EstimateModel.updateOne({ _id: estimateId, version: estimate.version, ownerId: actor.id },
        { $inc: { procurementSourceEpoch: 1 } }, { session, timestamps: false });
      if (!lock.matchedCount) throw stale();
      // Serialize with replacement/removal of the same lead's floor plan and budget edits.
      const lead = await LeadModel.updateOne({ _id: estimate.leadId, ownerId: actor.id, projectId: estimate.projectId ?? null },
        { $currentDate: { updatedAt: true } }, { session, timestamps: false });
      if (!lead.matchedCount) throw stale();
      const version = brief.version + 1, updatedAt = new Date();
      await EstimateBriefModel.create([{ _id: `${estimateId}:${version}`, estimateId, estimateVersion: estimate.version,
        leadId: estimate.leadId, version, actorId: actor.id, updatedBy: actor.name, updatedAt, ...text(input),
        rooms: brief.rooms.map(({ roomId, typeId }) => ({ roomId, typeId, ...text(submitted.get(roomId)) })) }], { session });
      await createAuditService(repository).appendInMongoTransaction({ actorId: actor.id, action: "estimate.brief.updated",
        entityType: "estimate", entityId: estimateId, occurredAt: updatedAt.toISOString(),
        oldValues: { version: brief.version }, newValues: { version, estimateVersion: estimate.version, roomCount: brief.rooms.length } }, session);
      return (await readEstimateDraftContext(actor, estimateId, session)).brief;
    });
  } catch (error) {
    if ((error as { code?: number }).code === 11000) throw stale();
    throw error;
  } finally { await session.endSession(); }
}

export const estimateBriefService = {
  read: async (actor: PublicUser, estimateId: string) => (await readEstimateDraftContext(actor, estimateId)).brief,
  save
};
