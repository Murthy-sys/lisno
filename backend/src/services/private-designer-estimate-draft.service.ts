import type mongoose from "mongoose";
import { ApiError } from "../middleware/errors.js";
import { EstimateModel } from "../models/Estimate.js";
import { LeadModel } from "../models/Lead.js";
import { ProjectModel } from "../models/Project.js";
import { PrivateDesignerEstimateDraftModel, PrivateDesignerEstimateDraftReceiptModel } from "../models/PrivateDesignerEstimateDraft.js";
import { assertEstimateEditable, requireEstimateStaffActor } from "./estimate-collaboration-policy.service.js";
import { designerDraftRecoveryRequired, hasUnreleasedDesignerDraft, readSharedEstimateWithoutDesignerDraft } from "./estimate-designer-draft-visibility.js";
import { quotationSnapshotDigest } from "./quotation-digest.js";
import type { PublicUser } from "./auth.service.js";

type Actor = Pick<PublicUser, "id" | "role">;
type Row = Record<string, any>;
type Scope = { leadId: string; projectId: string; estimateId: string; authorId: string };
type DraftMode = "add" | "edit";
type DraftCommand = { id: string; expectedDraftVersion: number; requestId: string };
type DraftSave = { expectedDraftVersion: number | null; sourceVersion: number; mode: DraftMode; reason: string; input: Row };
type DraftRelease = { scope: Scope; mode: DraftMode; receiptId: string; command: DraftCommand; commandDigest: string };

function notFound() {
  return new ApiError(404, "ESTIMATE_NOT_FOUND", "Estimate not found.");
}

function conflict(message = "The private draft changed. Reload it before continuing.") {
  return new ApiError(409, "DESIGNER_ESTIMATE_DRAFT_CONFLICT", message);
}

function scopeFor(actor: Actor, estimate: Row): Scope {
  if (actor.role !== "designer" || estimate.designPlanDesignerId !== actor.id || !estimate.projectId ||
    estimate.estimation?.workflowVersion !== 3 || estimate.estimation.phase !== "post" || !estimate.estimation.preApproval) throw notFound();
  return { leadId: String(estimate.leadId), projectId: String(estimate.projectId), estimateId: String(estimate._id), authorId: actor.id };
}

function draftId(scope: Scope, mode?: DraftMode) {
  return `designer-draft-${quotationSnapshotDigest(mode ? { ...scope, mode } : scope)}`;
}

function draftSlots(scope: Scope, mode?: DraftMode) {
  // The former single slot belongs to the mode saved on that record.
  const ids = mode ? [draftId(scope, mode)] : [draftId(scope, "add"), draftId(scope, "edit")];
  return { ...scope, ...(mode ? { mode } : {}), _id: { $in: [...ids, draftId(scope)] } };
}

function sourceDigest(source: Row) {
  const reference = source.estimation.finalApproval ?? source.estimation.preApproval;
  return quotationSnapshotDigest({
    version: source.version, roundId: reference.reviewRoundId, approvedVersion: reference.estimateVersion,
    requirementsVersion: source.estimation.requirementsVersion, designScopeRevision: source.estimation.designScopeRevision,
    status: source.estimation.status, pendingReviewRoundId: source.estimation.pendingReviewRoundId, editClosedAt: source.estimation.editClosedAt
  });
}

function view(draft: Row, stale: boolean) {
  return {
    id: String(draft._id), mode: draft.mode, reason: draft.reason, projectId: draft.projectId, estimateId: draft.estimateId,
    sourceVersion: draft.sourceVersion, version: draft.version, input: draft.input, stale, updatedAt: new Date(draft.updatedAt).toISOString()
  };
}

function optionallyInSession<T extends { session(value: mongoose.ClientSession): T }>(query: T, session?: mongoose.ClientSession): T {
  return session ? query.session(session) : query;
}

export async function findPrivateDesignerDraftSource(actor: Actor, leadId: string, projectId: string | null | undefined, session?: mongoose.ClientSession) {
  if (actor.role !== "designer" || !projectId) throw notFound();
  const query = EstimateModel.findOne({ leadId, projectId, designPlanDesignerId: actor.id })
    .select({ _id: 1, projectId: 1, leadId: 1, ownerId: 1, estimation: 1, version: 1, status: 1, designPlanDesignerId: 1, updatedAt: 1 })
    .select("+designerDraftContext");
  const source = await optionallyInSession(query, session).lean();
  if (!source) throw notFound();
  scopeFor(actor, source);
  const lead = await optionallyInSession(LeadModel.exists({ _id: leadId, projectId, ownerId: source.ownerId }), session);
  if (!lead) throw notFound();
  await requireEstimateStaffActor(actor.id, source, session, "designer");
  return source;
}

export async function readPrivateDesignerDraft(actor: Actor, source: Row, mode?: DraftMode) {
  const scope = scopeFor(actor, source);
  const draft = await PrivateDesignerEstimateDraftModel.findOne({ ...draftSlots(scope, mode), active: true })
    .sort({ updatedAt: -1, _id: 1 }).select("+input").lean();
  if (draft) return view(draft, draft.sourceDigest !== sourceDigest(source));
  const context = source.designerDraftContext;
  if (context?.actorId !== actor.id || (mode !== undefined && context.mode !== mode)) return null;
  let legacyRecoveryItem: { lineId: string; name: string; quantity: number; unit: string } | undefined;
  if (context.estimateVersion === source.version) {
    const candidate = await EstimateModel.findOne({ _id: scope.estimateId, projectId: scope.projectId, leadId: scope.leadId,
      version: source.version, "designerDraftContext.actorId": actor.id, "designerDraftContext.estimateVersion": source.version })
      .select("+designerDraftContext").lean();
    if (candidate) {
      try {
        const baseline = await readSharedEstimateWithoutDesignerDraft(candidate);
        const matches = candidate.lineItems.filter((line: Row) => line.id === context.lineId && line.included);
        const approved = baseline.lineItems?.find((line: Row) => line.id === context.lineId && line.included);
        if (matches.length === 1 && (context.mode === "add" ? !approved : Boolean(approved))) {
          const line = matches[0];
          legacyRecoveryItem = { lineId: line.id, name: line.mainLineName ?? line.specification, quantity: line.quantity, unit: line.unit };
        }
      } catch (error) {
        if (!(error instanceof ApiError) || error.code !== designerDraftRecoveryRequired().code) throw error;
      }
    }
  }
  return { ...view({
    ...scope, _id: draftId(scope), mode: context.mode, reason: context.reason, sourceVersion: context.estimateVersion,
    version: 1, input: null, updatedAt: source.updatedAt
  }, true), legacyRecoveryRequired: true, ...(legacyRecoveryItem ? { legacyRecoveryItem } : {}) };
}

async function fenceDraftAssignment(scope: Scope, session: mongoose.ClientSession) {
  const result = await ProjectModel.updateOne({
    _id: scope.projectId, estimationWorkflowVersion: 3, primaryDesignerId: scope.authorId
  }, { $inc: { estimationFenceEpoch: 1 } }, { session, timestamps: false });
  if (result.matchedCount !== 1) throw notFound();
}

export async function savePrivateDesignerDraft(actor: Actor, source: Row, command: DraftSave, session: mongoose.ClientSession) {
  const scope = scopeFor(actor, source);
  if (hasUnreleasedDesignerDraft(source)) throw designerDraftRecoveryRequired();
  assertEstimateEditable(source);
  if (command.sourceVersion !== source.version || command.input.expectedVersion !== undefined && command.input.expectedVersion !== command.sourceVersion)
    throw conflict("The shared estimate changed. Reload it before saving this draft.");
  const context = command.input.designerDraftContext;
  if (context && (context.mode !== command.mode || context.reason !== command.reason))
    throw new ApiError(400, "VALIDATION_ERROR", "The draft reason and edit mode must match the selected item.");
  await fenceDraftAssignment(scope, session);
  const slot = await PrivateDesignerEstimateDraftModel.findOne(draftSlots(scope, command.mode)).session(session).lean();
  const id = slot?._id ?? draftId(scope, command.mode);
  const fields = { ...scope, active: true, mode: command.mode, reason: command.reason, sourceVersion: source.version,
    sourceDigest: sourceDigest(source), input: { ...command.input, expectedVersion: source.version } };
  const filter = { _id: id, ...scope, mode: command.mode };
  if (command.expectedDraftVersion === null) {
    // Discard and submission remove the payload but preserve its version so older tabs cannot overwrite a new draft.
    if (!slot) {
      const [draft] = await PrivateDesignerEstimateDraftModel.create([{ ...fields, _id: id, version: 1 }], { session });
      return view(draft.toObject(), false);
    }
    if (slot.active) throw conflict();
    const draft = await PrivateDesignerEstimateDraftModel.findOneAndUpdate({ ...filter, active: false, version: slot.version },
      { $set: fields, $inc: { version: 1 } }, { session, returnDocument: "after", runValidators: true }).select("+input").lean();
    if (!draft) throw conflict();
    return view(draft, false);
  }
  const draft = await PrivateDesignerEstimateDraftModel.findOneAndUpdate({ ...filter, active: true, version: command.expectedDraftVersion },
    { $set: fields, $inc: { version: 1 } }, { session, returnDocument: "after", runValidators: true }).select("+input").lean();
  if (!draft) throw conflict();
  return view(draft, false);
}

export async function discardPrivateDesignerDraft(actor: Actor, source: Row, version: number, mode: DraftMode | undefined, session: mongoose.ClientSession) {
  const scope = scopeFor(actor, source);
  if (hasUnreleasedDesignerDraft(source)) throw designerDraftRecoveryRequired();
  await fenceDraftAssignment(scope, session);
  // Versions are scoped to a mode. Include inactive slots here so an old
  // unscoped request cannot delete the other mode after its own was cleared.
  const slots = await PrivateDesignerEstimateDraftModel.find(draftSlots(scope, mode))
    .select({ _id: 1, mode: 1, active: 1 }).limit(2).session(session).lean();
  if (slots.length > 1) throw conflict("Choose Add new item or Edit existing item before discarding a draft.");
  const [slot] = slots;
  if (!slot?.active) throw conflict();
  const discarded = await PrivateDesignerEstimateDraftModel.updateOne({ _id: slot._id, ...scope, mode: slot.mode, active: true, version },
    { $set: { active: false, reason: "" }, $unset: { input: 1 } }, { session });
  if (discarded.modifiedCount !== 1) throw conflict();
}

export async function checkPrivateDesignerDraftRelease(actor: Actor, source: Row, command: DraftCommand, input: Row,
  revision: Row | undefined, session: mongoose.ClientSession, additionProposalDigest?: string) {
  const scope = scopeFor(actor, source);
  if (hasUnreleasedDesignerDraft(source)) throw designerDraftRecoveryRequired();
  const mode = input.designerDraftContext?.mode;
  if (mode !== "add" && mode !== "edit") throw new ApiError(400, "VALIDATION_ERROR", "Choose a draft mode before submitting.");
  if (command.id !== draftId(scope, mode) && command.id !== draftId(scope)) throw notFound();
  const receiptId = `designer-draft-release-${quotationSnapshotDigest({ scope, requestId: command.requestId })}`;
  const commandDigest = quotationSnapshotDigest({ input, revision, ...(additionProposalDigest ? { additionProposalDigest } : {}) });
  const prior = await PrivateDesignerEstimateDraftReceiptModel.findOne({ _id: receiptId, ...scope }).session(session).lean();
  if (prior) {
    if (prior.draftId !== command.id || prior.draftVersion !== command.expectedDraftVersion || prior.commandDigest !== commandDigest)
      throw conflict("This submission identity was already used for a different draft.");
    if (prior.estimateVersion !== source.version)
      throw conflict("The draft was submitted, and the shared estimate has since changed. Refresh to view its status.");
    return { prior, release: undefined };
  }
  const draft = await PrivateDesignerEstimateDraftModel.findOne({ _id: command.id, ...scope, mode, active: true, version: command.expectedDraftVersion })
    .select("+input").session(session).lean();
  if (!draft) throw conflict();
  if (draft.sourceVersion !== source.version || draft.sourceDigest !== sourceDigest(source))
    throw conflict("The shared estimate changed. Review the latest estimate before submitting your private draft.");
  if (quotationSnapshotDigest(draft.input) !== quotationSnapshotDigest(input))
    throw conflict("Save the current item changes to the private draft before submitting.");
  const context = draft.input.designerDraftContext;
  if (!context || draft.mode === "edit" && (revision?.action !== "submit" ||
    revision.lineId !== context.line.lineId || revision.reason !== draft.reason) ||
    draft.mode === "add" && revision !== undefined)
    throw new ApiError(400, "VALIDATION_ERROR", "Select an item and confirm the matching draft action before submitting.");
  return { prior: undefined, release: { scope, mode, receiptId, command, commandDigest } satisfies DraftRelease };
}

export async function recordPrivateDesignerDraftRelease(release: DraftRelease, estimateVersion: number, revision: unknown,
  session: mongoose.ClientSession) {
  const { scope, mode, receiptId, command, commandDigest } = release;
  const applied = await PrivateDesignerEstimateDraftModel.updateOne({
    _id: command.id, ...scope, mode, active: true, version: command.expectedDraftVersion
  }, { $set: { active: false, reason: "" }, $unset: { input: 1 } }, { session });
  if (applied.modifiedCount !== 1) throw conflict();
  await PrivateDesignerEstimateDraftReceiptModel.create([{
    ...scope, _id: receiptId, draftId: command.id, draftVersion: command.expectedDraftVersion, requestId: command.requestId,
    estimateVersion, commandDigest, revision, createdAt: new Date()
  }], { session });
}
