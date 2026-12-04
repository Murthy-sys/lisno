import { isFurnitureVisitFeeLine } from "../contracts/furniture-visit-fee.js";
import type mongoose from "mongoose";
import { isDeepStrictEqual } from "node:util";
import { isCollaborativeEstimate, estimateWorkingCopyEditable, clientQuotationEditable, type EstimationLifecycle } from "../domain/estimation-lifecycle.js";
import { ApiError } from "../middleware/errors.js";
import { ProjectModel } from "../models/Project.js";
import { LeadModel } from "../models/Lead.js";
import { UserModel } from "../models/User.js";
import { DesignPlanReviewRoundModel } from "../models/DesignPlanReviewRound.js";
import type { PublicUser } from "./auth.service.js";

type Row = Record<string, any>;

/** Additional authority for mode selection; ordinary project access remains required. */
export function canChangeEstimatePricingMode(actor: Pick<PublicUser, "id" | "role">, estimate: Row, project: Row | null): boolean {
  const lifecycle = estimate.estimation;
  if (lifecycle?.workflowVersion !== 3 || project?.estimationWorkflowVersion !== 3 ||
    !["pre", "post"].includes(lifecycle.phase) || lifecycle.phase === "post" && !lifecycle.preApproval) return false;
  if (actor.role === "client") return project.clientId === actor.id && clientQuotationEditable(estimate);
  if (!estimateWorkingCopyEditable(estimate)) return false;
  return lifecycle.phase === "pre"
    ? actor.role === "estimator_sales" && estimate.ownerId === actor.id && project.assignedEstimatorId === actor.id
    : actor.role === "designer" && estimate.designPlanDesignerId === actor.id && project.primaryDesignerId === actor.id;
}

/** Compare effective values, including replacement/re-add attempts and removed mode metadata. */
export function assertEstimatePricingModeChanges(actor: Pick<PublicUser, "id" | "role">, estimate: Row,
  project: Row | null, nextLines: readonly Row[]): void {
  if (estimate.estimation?.workflowVersion !== 3 || canChangeEstimatePricingMode(actor, estimate, project)) return;
  const previous: Row[] = (estimate.lineItems ?? []).filter((line: Row) => line.source === "configuration");
  const next = nextLines.filter(line => line.source === "configuration");
  const sameLine = (a: Row, b: Row) => a.id && b.id && a.id === b.id || a.roomId === b.roomId && a.mainLineId === b.mainLineId;
  const changed = next.some(line => {
    const prior = previous.find(saved => sameLine(saved, line));
    const defaultMode = previous.find(saved => saved.mainLineId === line.mainLineId)?.pricingMode ?? "sub_vendor";
    return line.pricingMode !== (prior ? prior.pricingMode : defaultMode);
  });
  // Exclusion keeps stable saved choices. Dropping non-default rows would allow a later add to reset them.
  const droppedMode = previous.some(saved => saved.pricingMode && saved.pricingMode !== "sub_vendor" &&
    !next.some(line => sameLine(saved, line)));
  if (changed || droppedMode) throw new ApiError(403, "ESTIMATE_PRICING_MODE_FORBIDDEN",
    "The assigned Sales person can change pricing modes before initial approval. The primary Designer handles later changes.");
}

export function assertEstimateEditable(estimate: Row): void {
  if (!estimateWorkingCopyEditable(estimate)) throw new ApiError(409, "ESTIMATE_LOCKED",
    estimate.estimation?.editClosedAt ? estimate.estimation.workflowVersion === 3 ? "The quotation is approved. Unlock it before editing." : "Design and the final estimate are approved. Estimate editing is closed." :
      "Withdraw the pending review before editing this estimate.");
}

export function canStaffEditEstimate(actor: Pick<PublicUser, "id" | "role">, estimate: Row): boolean {
  return actor.role === "super_admin" || actor.role === "estimator_sales" && estimate.ownerId === actor.id ||
    actor.role === "designer" && isCollaborativeEstimate(estimate) && estimate.estimation.phase === "post" &&
      estimate.designPlanDesignerId === actor.id;
}

export async function requireEstimateStaffActor(actorId: string, estimate: Row, session?: mongoose.ClientSession, expectedRole?: PublicUser["role"]): Promise<void> {
  const query = UserModel.findOne({ _id: actorId, active: true, deletedAt: null });
  if (session) query.session(session);
  const actor = await query.lean();
  if (!actor || expectedRole && actor.role !== expectedRole || !canStaffEditEstimate({ id: actorId, role: actor.role }, estimate))
    throw new ApiError(404, "ESTIMATE_NOT_FOUND", "Estimate not found.");
  if (estimate.estimation?.workflowVersion === 3 && actor.role !== "super_admin") {
    const projectQuery = ProjectModel.findById(estimate.projectId);
    if (session) projectQuery.session(session);
    const project = await projectQuery.lean();
    if (!project || project.estimationWorkflowVersion !== 3 ||
      actor.role === "estimator_sales" && project.assignedEstimatorId !== actorId ||
      actor.role === "designer" && project.primaryDesignerId !== actorId)
      throw new ApiError(404, "ESTIMATE_NOT_FOUND", "Estimate not found.");
  }
}

/** All commercial, requirements, design and payment writers serialize on this project document. */
export async function fenceCollaborativeEstimate(estimate: Row, session: mongoose.ClientSession): Promise<Row | null> {
  if (!isCollaborativeEstimate(estimate)) return null;
  const project = await ProjectModel.findOneAndUpdate({
    _id: estimate.projectId, estimationWorkflowVersion: estimate.estimation.workflowVersion,
    estimateRequirementsVersion: estimate.estimation.requirementsVersion
  }, { $inc: { estimationFenceEpoch: 1 } }, { session, returnDocument: "after" }).lean();
  if (!project) throw new ApiError(409, "ESTIMATE_SOURCE_CONFLICT", "Project requirements changed. Refresh this estimate.");
  return project as Row;
}

export async function requireEstimateClientMembership(actor: PublicUser, estimate: Row,
  session?: mongoose.ClientSession): Promise<void> {
  const notFound = () => new ApiError(404, "ESTIMATE_NOT_FOUND", "Estimate not found.");
  if (!estimate.projectId) { if (isCollaborativeEstimate(estimate)) throw notFound(); return; }
  const query = ProjectModel.findById(estimate.projectId);
  if (session) query.session(session);
  const project = await query.lean();
  if (!isCollaborativeEstimate(estimate) && ![2, 3].includes(project?.estimationWorkflowVersion)) {
    if (project?.clientId && project.clientId !== actor.id) throw notFound();
    return;
  }
  if (actor.role !== "client" || !project || project.clientId !== actor.id || project.estimationWorkflowVersion !== estimate.estimation?.workflowVersion) throw notFound();
  const leadQuery = LeadModel.findById(estimate.leadId);
  if (session) leadQuery.session(session);
  const lead = await leadQuery.lean();
  if (!lead || lead.projectId !== estimate.projectId || String(project._id) !== estimate.projectId) throw notFound();
}

export async function currentFinalDesignBinding(estimate: Row, session: mongoose.ClientSession): Promise<{
  designReviewRoundId: string; designPlanVersion: number; designScopeRevision: number;
}> {
  const lifecycle = estimate.estimation as EstimationLifecycle;
  if (!lifecycle.preApproval || estimate.designPlanStatus !== "approved" ||
      lifecycle.approvedDesignScopeRevision !== lifecycle.designScopeRevision)
    throw new ApiError(409, "ESTIMATE_DESIGN_RECONCILIATION_REQUIRED", "Complete and approve design for the current scope before final estimation.");
  const round = await DesignPlanReviewRoundModel.findOne({
    estimateId: estimate._id ?? estimate.id, projectId: estimate.projectId,
    designPlanVersion: estimate.designPlanVersion, status: "approved", decision: "approve"
  }).sort({ decidedAt: -1, _id: 1 }).session(session).lean();
  if (!round || round.designScopeRevision !== lifecycle.designScopeRevision)
    throw new ApiError(409, "ESTIMATE_DESIGN_SOURCE_CONFLICT", "The current approved design source is unavailable.");
  return { designReviewRoundId: String(round._id), designPlanVersion: Number(round.designPlanVersion),
    designScopeRevision: lifecycle.designScopeRevision };
}

/** Prices alone do not alter physical scope; tiers and component selections can change materials or work. */
export function estimatePhysicalScopeChanged(before: Row, after: Row): boolean {
  const scope = (value: Row) => ({
    propertyType: value.propertyType, bedroomCount: value.bedroomCount ?? null,
    rooms: value.rooms ?? [], scopes: value.scopes ?? [], selectedMainBasketIds: value.selectedMainBasketIds ?? [],
    lines: (value.lineItems ?? []).filter((line: Row) => line.included && !isFurnitureVisitFeeLine(line)).map((line: Row) => ({
      id: line.id, roomId: line.roomId ?? null, roomName: line.roomName,
      mainBasketId: line.mainBasketId ?? null, mainLineId: line.mainLineId ?? line.catalogueId,
      dimensionsMandatory: line.dimensionsMandatory === true, dimensionRule: line.dimensionRule ?? null, dimensions: line.dimensions ?? null,
      modeTier: line.modeTier ?? "signature", selectedInHouseComponentIds: [...(line.selectedInHouseComponentIds ?? [])].sort(),
      specification: line.specification ?? null, quantity: line.quantity, unit: line.uomId ?? line.unit
    })).sort((a: Row, b: Row) => String(a.id).localeCompare(String(b.id)))
  });
  return !isDeepStrictEqual(scope(before), scope(after));
}

/** Workflow-only updates must not change the immutable priced revision identity. */
export function estimateQuotationContentChanged(before: Row, after: Row): boolean {
  return !isDeepStrictEqual(estimateQuotationContent(before), estimateQuotationContent(after));
}

/** Canonical commercial content used by both revision detection and approval-source validation. */
export function estimateQuotationContent(value: Row): Record<string, unknown> {
  return { propertyType: value.propertyType, bedroomCount: value.bedroomCount ?? null,
    rooms: value.rooms ?? [], scopes: value.scopes ?? [], selectedMainBasketIds: value.selectedMainBasketIds ?? [],
    selectedMainBasketClassifications: value.selectedMainBasketClassifications ?? [],
    lineItems: (value.lineItems ?? []).map((line: Row) => ({ ...line,
      ...(line.itemType === "main_line" ? { customizationType: line.customizationType ?? "standard" } : {}) })),
    subtotalPaise: value.subtotalPaise, gstPaise: value.gstPaise, totalPaise: value.totalPaise,
    ...(value.roundOffPaise === undefined ? {} : { roundOffPaise: value.roundOffPaise }) };
}
