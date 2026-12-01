import { DesignPlanReviewRoundModel } from "../../src/models/DesignPlanReviewRound.js";
import { DesignPlanSignoffModel } from "../../src/models/DesignPlanSignoff.js";
import { EstimateModel } from "../../src/models/Estimate.js";
import { ProjectModel } from "../../src/models/Project.js";
import { UserModel } from "../../src/models/User.js";
import { designSignoffDigest } from "../../src/domain/design-signoff.js";
import { readDesignSignoff } from "../../src/services/design-signoff.service.js";

/** Synthetic pre-Client-signoff evidence for tests focused on already-released work. */
export async function seedApprovedDesignSignoff(projectId: string, at: Date, options: { unsigned?: boolean } = {}) {
  const estimate = await EstimateModel.findOne({ projectId }).lean();
  const project = await ProjectModel.findById(projectId).lean();
  if (!estimate || !project || estimate.designPlanStatus !== "approved") throw new Error("Signoff fixture requires an already-approved project design.");
  const designerId = estimate.designPlanDesignerId || `${projectId}-responsible-designer`;
  await UserModel.collection.updateOne({ _id: designerId }, { $setOnInsert: {
    _id: designerId, role: "designer", active: true, deletedAt: null, name: "Synthetic responsible designer",
    email: `${designerId}@example.invalid`, emailNormalized: `${designerId}@example.invalid`
  } }, { upsert: true });
  await EstimateModel.collection.updateOne({ _id: estimate._id }, { $set: {
    designPlanDesignerId: designerId, designLifecycleVersion: estimate.designLifecycleVersion ?? 0
  } });
  if (project.estimationWorkflowVersion === 3 && !project.primaryDesignerId)
    await ProjectModel.collection.updateOne({ _id: projectId }, { $set: { primaryDesignerId: designerId } });
  const lifecycle = estimate.estimation;
  const roundId = lifecycle?.designApproval?.reviewRoundId ?? lifecycle?.finalApproval?.designReviewRoundId ?? `${projectId}-approved-design-v${estimate.designPlanVersion}`;
  const existing = await DesignPlanReviewRoundModel.findOne({ projectId, estimateId: estimate._id, designPlanVersion: estimate.designPlanVersion }).lean();
  if (!existing) await DesignPlanReviewRoundModel.collection.insertOne({
    _id: roundId, projectId, estimateId: estimate._id, leadId: estimate.leadId ?? `${projectId}-lead`,
    designPlanVersion: estimate.designPlanVersion, ...(lifecycle?.designScopeRevision ? { designScopeRevision: lifecycle.designScopeRevision } : {}),
    status: "approved", decision: "approve", decidedById: estimate.designPlanApprovedById ?? `${projectId}-client`,
    decidedByName: "Synthetic Client", decidedAt: estimate.designPlanApprovedAt ?? at,
    decisionSource: estimate.designPlanApprovalSource ?? "client_portal",
    submittedRevisionIds: [`${projectId}-approved-drawing`],
    attachments: [{ uploadId: `${projectId}-approved-upload`, sha256: "a".repeat(64), layoutType: "layout_2d" }]
  } as any);
  const view = await readDesignSignoff(projectId, undefined, { id: designerId, role: "designer" });
  if (options.unsigned) return view;
  const readyForLegacyFixture = view.state === "awaiting_client_signoff" && view.responsibleDesigner?.id === designerId &&
    (project.estimationWorkflowVersion !== 3 || !project.primaryDesignerId || project.primaryDesignerId === designerId);
  if (!view.source || !readyForLegacyFixture && !view.canSignOff && !view.procurementAllowed)
    throw new Error(`Approved signoff fixture is inconsistent: ${view.blockers.map(blocker => blocker.message).join(" ")}`);
  if (view.procurementAllowed) return view;
  const source = view.source;
  const record = {
    _id: `fixture-signoff-${designSignoffDigest({ projectId, source: source.sourceDigest })}`,
    projectId, estimateId: String(estimate._id), reviewRoundId: source.reviewRoundId,
    designPlanVersion: source.designPlanVersion, designScopeRevision: source.designScopeRevision,
    sourceDigest: source.sourceDigest, assignmentDigest: source.assignmentDigest,
    signerId: designerId, signerName: "Synthetic responsible designer", signedAt: at,
    declarationVersion: 1, note: "Synthetic approved-design signoff", idempotencyKey: `fixture-${source.sourceDigest}`,
    commandDigest: designSignoffDigest({ projectId, source: source.sourceDigest }), estimateReviewRoundId: null
  };
  const result = { ...view, state: "signed_off" as const, canSignOff: false, procurementAllowed: true, blockers: [],
    signoff: { id: record._id, reviewRoundId: record.reviewRoundId, designPlanVersion: record.designPlanVersion,
      designScopeRevision: record.designScopeRevision, sourceDigest: record.sourceDigest, signerId: record.signerId,
      signerName: record.signerName, signedAt: at.toISOString(), declarationVersion: 1, note: record.note } };
  await DesignPlanSignoffModel.create({ ...record, result });
  return result;
}
