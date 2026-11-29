import { newEstimationLifecycle } from "../../src/domain/estimation-lifecycle.js";
import { EstimateModel } from "../../src/models/Estimate.js";
import { EstimateClientReviewRoundModel } from "../../src/models/EstimateClientReviewRound.js";
import { DesignPlanReviewRoundModel } from "../../src/models/DesignPlanReviewRound.js";
import { DesignWorkflowStateModel } from "../../src/models/DesignWorkflowState.js";
import { ProjectModel } from "../../src/models/Project.js";
import { ProjectWorkflowTaskModel } from "../../src/models/ProjectWorkflowTask.js";
import { seedApprovedDesignSignoff } from "../fixtures/design-signoff.js";

export async function collaborativePurchasePreparation(projectId: string, at: Date) {
  await ProjectModel.updateOne({ _id: projectId }, { $set: { estimationWorkflowVersion: 2, estimateRequirementsVersion: 0, estimationFenceEpoch: 0, status: "planning", completionAuthority: "legacy_staff" } });
  await EstimateModel.updateOne({ _id: `estimate-${projectId}` }, { $set: { estimation: {
    ...newEstimationLifecycle(), phase: "post", approvedDesignScopeRevision: 1,
    preApproval: { reviewRoundId: `round-${projectId}`, estimateVersion: 1, approvedAt: at.toISOString() }
  }, designPlanStatus: "approved", designPlanVersion: 2, designPlanApprovedAt: at,
  designPlanApprovedById: "synthetic-client", designPlanApprovalSource: "client_portal" } });
  await ProjectWorkflowTaskModel.collection.updateMany({ projectId, kind: "site_execution" },
    { $set: { designPlanVersion: 2, preparationOnly: true } });
  await EstimateClientReviewRoundModel.collection.updateOne({ _id: `round-${projectId}` }, { $set: { projectId, phase: "pre" } });
  await DesignPlanReviewRoundModel.collection.insertOne({ _id: `design-${projectId}`, projectId, estimateId: `estimate-${projectId}`,
    designPlanVersion: 2, designScopeRevision: 1, status: "approved", decision: "approve",
    decidedById: "synthetic-client", decidedByName: "Synthetic Client", decidedAt: at,
    decisionSource: "client_portal", submittedRevisionIds: [`drawing-${projectId}`],
    attachments: [{ uploadId: `drawing-upload-${projectId}`, sha256: "d".repeat(64), layoutType: "layout_2d" }] } as never);
  await seedApprovedDesignSignoff(projectId, at);
}
export async function collaborativePurchaseFinal(projectId: string, at: Date, quantity?: number) {
  const pre = (await EstimateClientReviewRoundModel.findById(`round-${projectId}`).lean())!;
  const snapshot = structuredClone(pre.estimateSnapshot);
  if (quantity !== undefined) snapshot.lineItems[0].quantity = quantity;
  const finalId = `final-${projectId}`;
  await EstimateClientReviewRoundModel.collection.insertOne({ ...pre, _id: finalId, estimateVersion: 3, sendGeneration: 2, phase: "post", projectId,
    dedupeKey: `final-${projectId}`, estimateSnapshot: snapshot } as never);
  await EstimateModel.updateOne({ _id: `estimate-${projectId}` }, { $set: {
    "estimation.finalApproval": { reviewRoundId: finalId, estimateVersion: 3, approvedAt: at.toISOString(), requirementsVersion: 0,
      designReviewRoundId: `design-${projectId}`, designPlanVersion: 2, designScopeRevision: 1 },
    "estimation.status": "client_approved", "estimation.editClosedAt": at.toISOString(), "estimation.approvedDesignScopeRevision": 1,
    designPlanStatus: "approved", designPlanVersion: 2, designPlanApprovedAt: at, designPlanApprovedById: "synthetic-client"
  } });
}
export async function collaborativePurchasePayment(projectId: string, at: Date) {
  await DesignWorkflowStateModel.create({ _id: projectId, projectId, version: 1, estimationWorkflowVersion: 2,
    designStartedAt: at.toISOString(), initialPaymentAt: at.toISOString(), initialPaymentEstimateId: `estimate-${projectId}`,
    initialPaymentEstimateVersion: 3, initialPaymentReviewRoundId: `final-${projectId}`, initialPaymentDesignReviewRoundId: `design-${projectId}`,
    stages: {}, pauses: [], history: [] });
  await ProjectModel.updateOne({ _id: projectId }, { $set: { status: "active" } });
}
