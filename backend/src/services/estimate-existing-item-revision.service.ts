import { reconcileEstimateItemReviews } from "./estimate-item-reviews.service.js";
import { randomUUID } from "node:crypto";
import mongoose from "mongoose";
import { isFurnitureVisitFeeLine } from "../contracts/furniture-visit-fee.js";
import { isCustomCostLine } from "../domain/estimate-custom-costing.js";
import { ESTIMATE_COMPONENT_PRICING_BASIS } from "../domain/estimate-component-pricing.js";
import { estimateRevisionApprover, type EstimateRevisionApprover } from "../domain/estimate-existing-item-revision.js";
import { currentEstimateLineRateMatches } from "../domain/estimate-mode-pricing.js";
import { estimatePmcPaymentsAreValid } from "../domain/estimate-pmc-payment-split.js";
import { estimateWorkingCopyEditable } from "../domain/estimation-lifecycle.js";
import { ApiError } from "../middleware/errors.js";
import { AiEstimatorKnowledgeMainLineModel } from "../models/AiEstimatorKnowledgeMainLine.js";
import { EstimateModel } from "../models/Estimate.js";
import { EstimateClientReviewRoundModel } from "../models/EstimateClientReviewRound.js";
import { EstimateExistingItemRevisionModel } from "../models/EstimateExistingItemRevision.js";
import { ProjectModel } from "../models/Project.js";
import { UserModel } from "../models/User.js";
import { createMongoRepository } from "../repositories/mongo.js";
import type { AuditService } from "./audit.service.js";
import type { PublicUser } from "./auth.service.js";
import { estimatePhysicalScopeChanged, fenceCollaborativeEstimate } from "./estimate-collaboration-policy.service.js";
import { currentEstimateComponentPricingMatches } from "./estimate-component-pricing.service.js";
import { assertEstimateCustomCostingReady } from "./estimate-custom-costing-pricing.js";
import type { EstimatePublicationService } from "./estimate-publication.service.js";
import { recordEstimateChangeNotifications } from "./estimate-change-notifications.service.js";
import { presentEstimateInHouseResponse } from "./estimate-in-house-presentation.js";
import { formatPdfPaise } from "./estimate-pdf-pricing.js";
import { quotationSnapshotDigest } from "./quotation-digest.js";
import { invalidRevisionCustomPrice, priceRevisionCustomConversion, revisionCustomPriceFingerprint } from "./estimate-revision-custom-pricing.service.js";
import { estimatorCatalogueTierPricing, fenceEstimateInHouseComponentReferences, resolveEstimatorCatalogueLines } from "./estimator-catalogue.service.js";
import { assertSalesEstimateRevisionScope, currentSalesEstimateRevisionRequest, salesEstimateRevisionBaseline, salesEstimateRevisionDesignerAllowed } from "./sales-estimate-revision.service.js";

type Row = Record<string, any>;
type Actor = Pick<PublicUser, "id" | "role">;
type ProposalStatus = "preview" | "pending" | "returned" | "approved" | "awaiting_client" | "client_approved" |
  "client_changes_requested" | "stale";

export interface ExistingEstimateProposalInput {
  action: "preview" | "submit";
  lineId: string;
  reason: string;
  proposedCustomUnitRatePaise?: number;
  changeKind?: "add" | "edit";
  proposalDigest?: string;
}

export interface ExistingEstimateProposalView {
  id?: string;
  projectId: string;
  estimateId: string;
  lineId: string;
  changeKind?: "add" | "edit";
  status: ProposalStatus;
  reason: string;
  originalLinePaise: number;
  proposedLinePaise: number;
  originalSubtotalPaise: number;
  proposedSubtotalPaise: number;
  originalTotalPaise: number;
  proposedTotalPaise: number;
  approverRole: EstimateRevisionApprover;
  expectedVersion: number;
  reviewerNote?: string;
  proposalDigest?: string;
  changes?: Array<{ label: string; approved: string; proposed: string }>;
}

const notFound = () => new ApiError(404, "ESTIMATE_REVISION_NOT_FOUND", "Estimate revision request not found.");
const stale = () => new ApiError(409, "ESTIMATE_REVISION_STALE", "The estimate or request changed. Refresh before continuing.");
const requiresApproval = () => new ApiError(409, "ESTIMATE_EXISTING_ITEM_APPROVAL_REQUIRED", "Submit changes to approved items from the Designer’s existing-item editor.");

function paise(integer: unknown, rupees: unknown): number {
  const amount = integer ?? (typeof rupees === "number" ? rupees * 100 : undefined);
  if (typeof amount !== "number" || !Number.isSafeInteger(amount) || amount < 0)
    throw new ApiError(409, "ESTIMATE_REVISION_UNPRICED", "A payable estimate amount is unavailable.");
  return amount;
}

/** The commercial values that may affect review or change the published price. */
function revisionLineValues(line: Row) {
  return {
    id: line.id, included: line.included === true, roomId: line.roomId ?? null, roomName: line.roomName,
    mainLineId: line.mainLineId ?? line.catalogueId, mainBasketId: line.mainBasketId ?? null,
    classification: line.classification ?? "standard", customizationType: line.customizationType ?? "standard",
    priceMode: line.pricingMode ?? null, modeTier: line.modeTier ?? null,
    quantity: line.quantity, unit: line.uomId ?? line.unit, dimensions: line.dimensions ?? null,
    components: line.selectedInHouseComponentIds ?? [], specification: line.specification ?? null,
    rate: line.ratePaise ?? (typeof line.rate === "number" ? line.rate * 100 : null),
    amount: line.amountPaise ?? (typeof line.amount === "number" ? line.amount * 100 : null),
    estimateNotes: line.estimateNotes ?? null,
    pmcPaymentSplit: line.pmcPaymentSplit ?? null,
    customCostApproval: line.customCostApproval ?? null
  };
}

function revisionCommercialDigest(line: Row): string {
  const { customCostApproval: _evidence, ...values } = revisionLineValues(line);
  return quotationSnapshotDigest(values);
}

function pricingDigest(estimate: Row, changeKind?: "add" | "edit"): string {
  return quotationSnapshotDigest({
    lines: (estimate.lineItems ?? []).map(revisionLineValues), subtotalPaise: estimate.subtotalPaise, gstPaise: estimate.gstPaise,
    totalPaise: estimate.totalPaise, roundOffPaise: estimate.roundOffPaise,
    ...(changeKind === "add" ? { selectedMainBasketIds: estimate.selectedMainBasketIds,
      selectedMainBasketClassifications: estimate.selectedMainBasketClassifications } : {})
  });
}

async function changeSummary(original: Row, proposed: Row, session: mongoose.ClientSession, customUnitRatePaise?: number) {
  const [originalView, proposedView] = await presentEstimateInHouseResponse([original, proposed], session);
  const components = (line: Row) => (line.selectedInHouseComponentIds ?? []).map((componentId: string) => {
    const component = line.componentPricing?.components?.find((entry: Row) => entry.id === componentId);
    return component ? [component.basketName, component.subBasketName].filter(Boolean).join(" / ") : "";
  }).filter(Boolean).join(", ");
  const rawComponents = (line: Row) => [...(line.selectedInHouseComponentIds ?? [])].sort();
  const selectionChanged = quotationSnapshotDigest(rawComponents(original)) !== quotationSnapshotDigest(rawComponents(proposed));
  const rate = (line: Row) => {
    const value = line.ratePaise ?? (typeof line.rate === "number" ? Math.round(line.rate * 100) : null);
    return value == null ? "" : `₹${formatPdfPaise(value)}`;
  };
  const values = (line: Row) => ({
    Quantity: `${line.quantity} ${line.unit ?? ""}`.trim(),
    Unit: line.uomCode ? `${line.unit ?? line.uomName ?? ""} (${line.uomCode})` : line.unit ?? "",
    "Selling rate": rate(line),
    Specification: line.specification ?? "",
    Dimensions: line.dimensions ? Object.values(line.dimensions).filter(Boolean).join(" × ") : "",
    "Pricing mode": line.pricingMode === "sub_vendor" ? "Sub-vendor" : line.pricingMode === "in_house" ? "In-house" :
      line.pricingMode === "pmc" ? "PMC" : "",
    Tier: line.modeTier ?? "",
    Classification: line.classification ?? "standard",
    Customization: line.customizationType ?? "standard",
    Notes: (line.estimateNotes ?? []).join("\n")
  });
  const before = values(original), after = values(proposed);
  const changes: NonNullable<ExistingEstimateProposalView["changes"]> = (Object.keys(before) as Array<keyof typeof before>)
    .filter(label => before[label] !== after[label] || customUnitRatePaise !== undefined && label === "Quantity")
    .map(label => ({ label, approved: String(before[label]), proposed: String(after[label]) }));
  if (selectionChanged) {
    const approved = components(originalView ?? {}), next = components(proposedView ?? {});
    changes.push({ label: "In-house components", approved: approved || (rawComponents(original).length ? "Previous selection" : "None"),
      proposed: next || (rawComponents(proposed).length ? "Updated selection" : "None") });
  }
  if (customUnitRatePaise !== undefined) {
    const previouslySoldAtUnitRate = isCustomCostLine(original) && original.pricingMode !== "pmc" && proposed.pricingMode !== "pmc";
    changes.push({ label: proposed.pricingMode === "pmc" ? "Proposed vendor base unit rate before GST" : "Proposed unit rate before GST",
      approved: previouslySoldAtUnitRate && rate(original) ? `${rate(original)} / ${original.unit}` : "",
      proposed: `₹${formatPdfPaise(customUnitRatePaise)} / ${proposed.unit}` });
    if (proposed.pricingMode === "pmc") {
      const vendorAmount = (line: Row) => Number.isSafeInteger(line.pmcPaymentSplit?.vendorAmountPaise)
        ? `₹${formatPdfPaise(line.pmcPaymentSplit.vendorAmountPaise)}` : "";
      changes.push({ label: "Vendor estimate before GST", approved: vendorAmount(original), proposed: vendorAmount(proposed) });
    }
  }
  return changes;
}

async function approvedBaseline(estimate: Row, session?: mongoose.ClientSession) {
  const reference = salesEstimateRevisionBaseline(estimate);
  if (!reference) throw stale();
  const query = EstimateClientReviewRoundModel.findOne({
    _id: reference.reviewRoundId, estimateId: estimate._id ?? estimate.id, leadId: estimate.leadId, projectId: estimate.projectId,
    estimateVersion: reference.estimateVersion, workflowVersion: 3, status: "approved", decision: "approve"
  }).select({ estimateSnapshot: 1, sourceDigest: 1 });
  if (session) query.session(session);
  const round = await query.lean();
  if (!round?.estimateSnapshot || round.sourceDigest !== quotationSnapshotDigest(round.estimateSnapshot)) throw stale();
  return { reference, snapshot: round.estimateSnapshot };
}

export async function assertNoDirectApprovedEstimateChanges(estimate: Row, priced: Row, session?: mongoose.ClientSession,
  compareAgainst: "saved" | "approved" = "saved") {
  if (estimate.estimation?.workflowVersion !== 3 || estimate.estimation.phase !== "post" || !estimate.estimation.preApproval) return;
  const { snapshot } = await approvedBaseline(estimate, session);
  const savedLines = compareAgainst === "saved" ? new Map((estimate.lineItems ?? []).map((line: Row) => [line.id, line])) : null;
  const pricedLines = new Map((priced.lineItems ?? []).map((line: Row) => [line.id, line]));
  const changed = snapshot.lineItems.some((saved: Row) => {
    if (!saved.included || isFurnitureVisitFeeLine(saved)) return false;
    const current = pricedLines.get(saved.id) as Row | undefined;
    const previous = savedLines ? savedLines.get(saved.id) as Row | undefined : saved;
    if (!current?.included && !previous?.included) return false;
    return !current || !previous || quotationSnapshotDigest(revisionLineValues(previous)) !== quotationSnapshotDigest(revisionLineValues(current));
  });
  if (changed) throw requiresApproval();
}

export function assertPrivateDesignerAdditionScope(previous: Row, priced: Row, added: Row) {
  const lines = (estimate: Row) => (estimate.lineItems as Row[])
    .filter(line => line.included && !isFurnitureVisitFeeLine(line) && line.id !== added.id)
    .map(revisionLineValues).sort((a, b) => String(a.id).localeCompare(String(b.id)));
  const setup = (estimate: Row) => {
    const basketIds = (estimate.selectedMainBasketIds ?? []) as string[];
    const classifications = (estimate.selectedMainBasketClassifications ?? []) as Row[];
    const previousBasketIds = (previous.selectedMainBasketIds ?? []) as string[];
    const existingBaskets = basketIds.filter(id => id !== added.mainBasketId || previousBasketIds.includes(id));
    return {
      propertyType: estimate.propertyType, bedroomCount: estimate.bedroomCount ?? null, rooms: estimate.rooms, scopes: estimate.scopes,
      baskets: [...existingBaskets].sort().map(id => [id, classifications.find(row => row.mainBasketId === id)?.classification ?? "standard"])
    };
  };
  if (quotationSnapshotDigest(lines(previous)) !== quotationSnapshotDigest(lines(priced)) ||
    quotationSnapshotDigest(setup(previous)) !== quotationSnapshotDigest(setup(priced))) {
    throw new ApiError(409, "ESTIMATE_REVISION_WORKING_DRAFT_CHANGED", "Submit only the selected new item. Reload the estimate before submitting other changes.");
  }
}

export async function isUnapprovedAdditionBasket(estimate: Row, basketId: string, session: mongoose.ClientSession): Promise<boolean> {
  const { snapshot } = await approvedBaseline(estimate, session);
  return !(snapshot.selectedMainBasketIds ?? []).includes(basketId);
}

export async function unapprovedConfiguredAdditions(estimate: Row, session?: mongoose.ClientSession): Promise<Row[]> {
  if (estimate.estimation?.workflowVersion !== 3 || estimate.estimation.phase !== "post" || !estimate.estimation.preApproval) return [];
  const configured = (estimate.lineItems as Row[]).filter(line => line.included && line.source === "configuration");
  if (!configured.length) return [];
  const { snapshot } = await approvedBaseline(estimate, session);
  const approvedIds = new Set(snapshot.lineItems.filter((line: Row) => line.included).map((line: Row) => line.id));
  return configured.filter(line => !approvedIds.has(line.id));
}

/** An applied Designer proposal may only be sent through its recorded approval path. */
export async function assertNoUnboundExistingItemRevisionPublication(estimate: Row, session?: mongoose.ClientSession) {
  if (estimate.estimation?.workflowVersion !== 3 || estimate.estimation.phase !== "post") return;
  const baseline = salesEstimateRevisionBaseline(estimate);
  if (!baseline) return;
  if (estimate.pendingDesignerAddition || (await unapprovedConfiguredAdditions(estimate, session)).length) {
    throw new ApiError(409, "ESTIMATE_ADDITION_APPROVAL_REQUIRED", "Submit the added item for internal estimate approval before sending the quotation.");
  }
  const query = EstimateExistingItemRevisionModel.exists({
    estimateId: estimate._id, projectId: estimate.projectId, baselineRoundId: baseline.reviewRoundId,
    publicationEstimateVersion: { $lte: estimate.version }, status: { $in: ["approved", "awaiting_client", "stale"] }
  });
  if (session) query.session(session);
  if (await query) await assertNoDirectApprovedEstimateChanges(estimate, estimate, session, "approved");
}

function sourceCurrent(request: Row, source: Row, project: Row | null) {
  const baseline = salesEstimateRevisionBaseline(source);
  return project?.estimationWorkflowVersion === 3 && project.primaryDesignerId === request.designerId &&
    project.assignedEstimatorId === request.salesId && source.designPlanDesignerId === request.designerId &&
    source.ownerId === request.salesId && source.estimation?.requirementsVersion === request.requirementsVersion &&
    baseline?.reviewRoundId === request.baselineRoundId && baseline?.estimateVersion === request.baselineVersion;
}

export function canActOnEstimateRevisionTask(request: Row, source: Row, project: Row | null, actor: Actor): boolean {
  if (!sourceCurrent(request, source, project) || !estimateWorkingCopyEditable(source) || actor.role !== request.approverRole ||
    actor.role === "estimator_sales" && actor.id !== request.salesId) return false;
  return request.status === "pending" && request.estimateVersion === source.version ||
    request.status === "approved" && request.publicationEstimateVersion === source.version && request.reviewerId === actor.id;
}

function toView(request: Row, status: ProposalStatus = request.status): ExistingEstimateProposalView {
  return {
    ...(request._id ? { id: String(request._id) } : {}), projectId: request.projectId, estimateId: request.estimateId,
    lineId: request.lineId, ...(request.changeKind ? { changeKind: request.changeKind } : {}), status, reason: request.reason, originalLinePaise: request.originalLinePaise,
    proposedLinePaise: request.proposedLinePaise, originalSubtotalPaise: request.originalSubtotalPaise,
    proposedSubtotalPaise: request.proposedSubtotalPaise, originalTotalPaise: request.originalTotalPaise,
    proposedTotalPaise: request.proposedTotalPaise, approverRole: request.approverRole, expectedVersion: request.version,
    ...(request.reviewerNote ? { reviewerNote: request.reviewerNote } : {}),
    ...(status === "preview" ? { proposalDigest: request.proposalDigest } : {}),
    changes: request.changes ?? []
  };
}

async function visibleStatus(request: Row, source: Row, project: Row | null): Promise<ProposalStatus> {
  if (request.status === "awaiting_client") {
    const round = await EstimateClientReviewRoundModel.findOne({ _id: request.clientReviewRoundId,
      estimateId: request.estimateId, projectId: request.projectId, "existingItemRevisionEvidence.requestId": request._id })
      .select({ status: 1 }).lean();
    if (round?.status === "pending") return "awaiting_client";
    if (round?.status === "approved") return "client_approved";
    if (round?.status === "changes_requested") return "client_changes_requested";
    return "stale";
  }
  if (request.status === "pending" || request.status === "approved") {
    const expected = request.status === "approved" ? request.publicationEstimateVersion : request.estimateVersion;
    if (!sourceCurrent(request, source, project) || expected !== source.version || !estimateWorkingCopyEditable(source)) return "stale";
  }
  return request.status;
}

export async function estimateExistingRevisionView(actor: Actor, source: Row, project: Row | null) {
  if (!project || actor.role === "designer" && project.primaryDesignerId !== actor.id ||
    actor.role === "estimator_sales" && (project.assignedEstimatorId !== actor.id || source.ownerId !== actor.id) ||
    !["designer", "estimator_sales", "super_admin"].includes(actor.role)) return undefined;
  const request = await EstimateExistingItemRevisionModel.findOne({ estimateId: source._id ?? source.id, projectId: project._id })
    .sort({ createdAt: -1, _id: -1 }).lean();
  if (request && actor.role !== "designer" &&
    (request.approverRole !== actor.role || project.primaryDesignerId !== request.designerId ||
      source.designPlanDesignerId !== request.designerId || project.assignedEstimatorId !== request.salesId ||
      source.ownerId !== request.salesId || actor.role === "estimator_sales" && request.salesId !== actor.id)) return undefined;
  return request ? toView(request, await visibleStatus(request, source, project)) : undefined;
}

function canReadExistingRevisionItems(actor: Actor, source: Row, project: Row | null): boolean {
  return actor.role === "designer" && project?.estimationWorkflowVersion === 3 && project.primaryDesignerId === actor.id &&
    source.designPlanDesignerId === actor.id && source.estimation?.workflowVersion === 3 &&
    source.estimation.phase === "post" && Boolean(source.estimation.preApproval);
}

export function estimateExistingRevisionInventory(actor: Actor, source: Row, project: Row | null, savedLines: Row[]) {
  if (!canReadExistingRevisionItems(actor, source, project)) return undefined;
  return { lineItems: savedLines.filter(line => !isFurnitureVisitFeeLine(line))
    .map(({ pmcMarginSnapshot: _pmcMarginSnapshot, ...line }) => line) };
}

export async function estimateExistingRevisionBaseline(actor: Actor, source: Row, project: Row | null) {
  if (!canReadExistingRevisionItems(actor, source, project)) return undefined;
  const { snapshot } = await approvedBaseline(source);
  return { lineItems: snapshot.lineItems.filter((line: Row) => line.included && !isFurnitureVisitFeeLine(line)) };
}

export async function assertWorkingEstimateReadyForRevision(source: Row, lineId: string, session: mongoose.ClientSession) {
  try {
    await assertSalesEstimateRevisionScope(source, source, lineId, session);
  } catch (error) {
    if (!(error instanceof ApiError) || error.code !== "ESTIMATE_SALES_REVISION_SCOPE_CHANGED") throw error;
    throw new ApiError(409, "ESTIMATE_REVISION_WORKING_DRAFT_CHANGED",
      "The working estimate has other changes. Finish or discard those changes before proposing an edit to this approved item.");
  }
}

export async function stageExistingEstimateRevision(input: {
  actor: Actor; source: Row; priced: Row; project: Row | null; command: ExistingEstimateProposalInput;
  audit: AuditService; session: mongoose.ClientSession
}) {
  const { actor, source, priced, project, command, audit, session } = input;
  if (actor.role !== "designer" || !salesEstimateRevisionDesignerAllowed(source, project, actor.id)) throw notFound();
  if (currentSalesEstimateRevisionRequest(source, project)) throw stale();
  const { reference, snapshot } = await approvedBaseline(source, session);
  const changeKind = command.changeKind ?? "edit";
  const isAddition = changeKind === "add";
  const original = snapshot.lineItems.find((line: Row) => line.id === command.lineId && line.included);
  const proposed = priced.lineItems.find((line: Row) => line.id === command.lineId && line.included);
  if (!proposed || isFurnitureVisitFeeLine(proposed) || (isAddition ? original : !original)) throw notFound();
  const customUnitRate = command.proposedCustomUnitRatePaise;
  if (isAddition) {
    if (customUnitRate !== undefined || proposed.source !== "configuration" ||
      isCustomCostLine(proposed) && !proposed.customCostApproval) throw invalidRevisionCustomPrice();
    if (source.pendingDesignerAddition && (source.pendingDesignerAddition.lineId !== proposed.id ||
      source.pendingDesignerAddition.designerId !== actor.id)) throw stale();
    assertPrivateDesignerAdditionScope(snapshot, source, proposed);
    assertPrivateDesignerAdditionScope(snapshot, priced, proposed);
  } else {
    const isProposedCustom = isCustomCostLine(proposed);
    const canRepriceCustom = original.source === "configuration" && (original.itemType ?? "main_line") === "main_line" && isProposedCustom;
    const needsCustomRate = isProposedCustom && (!isCustomCostLine(original) || !proposed.customCostApproval);
    if (customUnitRate === undefined ? needsCustomRate : !canRepriceCustom) throw invalidRevisionCustomPrice();
    await assertSalesEstimateRevisionScope(source, priced, command.lineId, session);
    const saved = source.lineItems.find((line: Row) => line.id === command.lineId);
    const refreshesCustomEvidence = customUnitRate !== undefined && isCustomCostLine(original) &&
      (!saved?.customCostApproval || ["revisionId", "sourceItemVersion", "sourceRevisionVersion", "uomDecimalScale"]
        .some(field => saved[field] !== proposed[field]));
    if (!refreshesCustomEvidence && revisionCommercialDigest(original) === revisionCommercialDigest(proposed))
      throw new ApiError(400, "ESTIMATE_REVISION_UNCHANGED", "Change the selected item before requesting approval.");
  }
  if (priced.isIncomplete) throw stale();
  const originalLinePaise = isAddition ? 0 : paise(original.amountPaise, original.amount);
  const proposedLinePaise = paise(proposed.amountPaise, proposed.amount);
  const originalSubtotalPaise = paise(snapshot.subtotalPaise, snapshot.subtotal);
  const proposedSubtotalPaise = paise(priced.subtotalPaise, priced.subtotal);
  const originalTotalPaise = paise(snapshot.totalPaise, snapshot.total);
  const proposedTotalPaise = paise(priced.totalPaise, priced.total);
  const approverRole = estimateRevisionApprover(originalSubtotalPaise, proposedSubtotalPaise);
  const amounts = { originalLinePaise, proposedLinePaise, originalSubtotalPaise, proposedSubtotalPaise,
    originalTotalPaise, proposedTotalPaise, approverRole };
  const { subtotalPaise, gstPaise, totalPaise, roundOffPaise, subtotal, gst, total, pmcPaymentSummary, isIncomplete } = priced;
  const included = new Map<string, Row>(priced.lineItems.filter((line: Row) => line.included === true)
    .map((line: Row) => [line.id, line]));
  // Preserve excluded saved rows. They carry working choices, but are outside this approval.
  const lineItems = source.lineItems.flatMap((saved: Row) => {
    const next = included.get(saved.id);
    if (next) {
      included.delete(saved.id);
      return [next];
    }
    return saved.included ? [] : [saved];
  });
  lineItems.push(...included.values());
  const proposal = { lineItems, subtotalPaise, gstPaise, totalPaise, roundOffPaise, subtotal, gst, total, pmcPaymentSummary, isIncomplete,
    ...(isAddition ? { selectedMainBasketIds: priced.selectedMainBasketIds,
      selectedMainBasketClassifications: priced.selectedMainBasketClassifications } : {}) };
  const base = {
    estimateId: String(source._id), leadId: source.leadId, projectId: source.projectId, estimateVersion: source.version,
    baselineRoundId: reference.reviewRoundId, baselineVersion: reference.estimateVersion,
    requirementsVersion: source.estimation.requirementsVersion, designerId: actor.id, salesId: source.ownerId,
    lineId: command.lineId, itemName: proposed.mainLineName ?? proposed.description ?? proposed.specification ?? proposed.catalogueId,
    reason: command.reason, changeKind, ...amounts, pricingDigest: pricingDigest(proposal, changeKind),
    ...(customUnitRate === undefined ? {} : { proposedCustomUnitRatePaise: customUnitRate }),
    changes: isAddition ? [
      { label: "New item", approved: "", proposed: String(proposed.mainLineName ?? proposed.catalogueId) },
      { label: "Quantity", approved: "", proposed: `${proposed.quantity} ${proposed.unit}` },
      ...await changeSummary({ ...proposed, rate: null, ratePaise: null }, proposed, session)
    ] : await changeSummary(original, proposed, session, customUnitRate)
  };
  const proposalDigest = quotationSnapshotDigest({ ...base, proposal });
  if (command.action === "preview") return toView({ ...base, proposalDigest, version: 0 }, "preview");
  if ((!isAddition || command.proposalDigest !== undefined) && proposalDigest !== command.proposalDigest)
    throw new ApiError(409, "ESTIMATE_REVISION_PREVIEW_CHANGED", "The proposed price changed. Preview the estimate change again before submitting.");
  const open = await EstimateExistingItemRevisionModel.find({
    estimateId: base.estimateId, projectId: base.projectId, status: { $in: ["pending", "approved"] }
  }).session(session).lean();
  for (const request of open) {
    if (request.status === "pending" && request.proposalDigest === proposalDigest) return toView(request);
    if (sourceCurrent(request, source, project) && [request.estimateVersion, request.publicationEstimateVersion].includes(source.version))
      throw new ApiError(409, "ESTIMATE_REVISION_PENDING", "An existing item revision already awaits review.");
  }
  if (open.length) await EstimateExistingItemRevisionModel.updateMany({ _id: { $in: open.map(request => request._id) } },
    { $set: { status: "stale" }, $inc: { version: 1 } }, { session });
  const requestId = `estimate-revision-${randomUUID()}`;
  const reviewedProposal = customUnitRate === undefined ? proposal : {
    ...proposal,
    lineItems: proposal.lineItems.map((line: Row) => line.id === command.lineId ? {
      ...line, customCostApproval: { decisionId: requestId,
        sourceFingerprint: revisionCustomPriceFingerprint(base.estimateId, line, customUnitRate) }
    } : line)
  };
  const [created] = await EstimateExistingItemRevisionModel.create([{
    ...base, _id: requestId, proposal: reviewedProposal, proposalDigest, pricingDigest: pricingDigest(reviewedProposal, changeKind), status: "pending", version: 1
  }], { session });
  if (!created) throw stale();
  await recordEstimateChangeNotifications({ requestId, projectId: base.projectId, salesId: base.salesId, approverRole, changeKind, actorId: actor.id }, session);
  await audit.appendInMongoTransaction({
    actorId: actor.id, action: "estimate_existing_item_revision_requested", entityType: "estimate", entityId: base.estimateId,
    occurredAt: new Date().toISOString(), oldValues: {},
    newValues: { requestId: created._id, lineId: base.lineId, changeKind, baselineRoundId: base.baselineRoundId, reason: base.reason, ...amounts }
  }, session);
  return toView(created.toObject());
}

function reviewerFilter(actor: Actor): Row {
  if (actor.role === "super_admin") return { approverRole: "super_admin" };
  if (actor.role === "estimator_sales") return { approverRole: "estimator_sales", salesId: actor.id };
  throw notFound();
}

export async function listExistingEstimateRevisionApprovals(actor: Actor) {
  const requests = await EstimateExistingItemRevisionModel.find({ ...reviewerFilter(actor),
    $or: [{ status: "pending" }, { status: "approved", reviewerId: actor.id }] }).sort({ createdAt: 1, _id: 1 }).lean();
  const projectIds = [...new Set(requests.map(request => request.projectId))];
  const estimateIds = [...new Set(requests.map(request => request.estimateId))];
  const [projects, estimates] = await Promise.all([
    ProjectModel.find({ _id: { $in: projectIds } }).select({ name: 1, primaryDesignerId: 1, assignedEstimatorId: 1, estimationWorkflowVersion: 1 }).lean(),
    EstimateModel.find({ _id: { $in: estimateIds } }).select({ projectId: 1, estimation: 1, designPlanDesignerId: 1, ownerId: 1, version: 1, status: 1 }).lean()
  ]);
  const byProject = new Map(projects.map(project => [String(project._id), project]));
  const byEstimate = new Map(estimates.map(estimate => [String(estimate._id), estimate]));
  const entries = [];
  for (const request of requests) {
    const project = byProject.get(request.projectId);
    const estimate = byEstimate.get(request.estimateId);
    if (!project || !estimate || estimate.projectId !== request.projectId) continue;
    const status = await visibleStatus(request, estimate, project);
    if (status !== "stale") entries.push({ ...toView(request, status), projectName: project.name, itemName: request.itemName, leadId: request.leadId });
  }
  return entries;
}

export async function decideExistingEstimateRevision(actor: Actor, requestId: string,
  command: { expectedVersion: number; decision: "approve" | "return"; note: string },
  services: { publication: EstimatePublicationService; audit: AuditService }) {
  const filter = { _id: requestId, ...reviewerFilter(actor) };
  const result = await mongoose.connection.transaction(async session => {
    await createMongoRepository(session).coordinateAuthorizationMutation();
    const request = await EstimateExistingItemRevisionModel.findOne(filter).select("+proposal").session(session).lean();
    if (!request) throw notFound();
    if (request.proposedCustomUnitRatePaise !== undefined && request.designerId === actor.id) throw notFound();
    const source = await EstimateModel.findById(request.estimateId)
      .select("+lineItems.pmcMarginSnapshot +salesRevisionRequest +pendingDesignerAddition").session(session);
    if (!source || source.projectId !== request.projectId || source.leadId !== request.leadId) throw notFound();
    const user = await UserModel.exists({ _id: actor.id, role: actor.role, active: true, deletedAt: null }).session(session);
    if (!user) throw notFound();
    const project = await fenceCollaborativeEstimate(source.toObject(), session);
    if (!sourceCurrent(request, source.toObject(), project)) throw stale();
    if (request.status === "approved" && command.decision === "approve" && request.reviewerId === actor.id &&
      request.reviewerNote === command.note && request.publicationEstimateVersion === source.version &&
      [request.version, request.version - 1].includes(command.expectedVersion))
      return request;
    if (request.status !== "pending" || request.version !== command.expectedVersion ||
      request.estimateVersion !== source.version || !estimateWorkingCopyEditable(source)) throw stale();
    const reviewedAt = new Date();
    const status = command.decision === "approve" ? "approved" : "returned";
    const decision: Row = { status, reviewerId: actor.id, reviewerNote: command.note, reviewedAt };
    if (status === "approved") {
      const before = source.toObject();
      const pmcPaymentSummary = request.proposal.pmcPaymentSummary;
      const priced = { ...before, ...request.proposal, pmcPaymentSummary };
      if (request.pricingDigest !== pricingDigest(priced, request.changeKind) || !estimatePmcPaymentsAreValid(priced, { requirePmcSplit: true })) throw stale();
      const line = priced.lineItems.find((candidate: Row) => candidate.id === request.lineId && candidate.included);
      if (!line) throw stale();
      if (request.changeKind === "add") {
        const { snapshot } = await approvedBaseline(before, session);
        if (snapshot.lineItems.some((candidate: Row) => candidate.id === line.id && candidate.included)) throw stale();
        assertPrivateDesignerAdditionScope(snapshot, before, line);
        assertPrivateDesignerAdditionScope(snapshot, priced, line);
        if (isCustomCostLine(line)) await assertEstimateCustomCostingReady(priced, session);
        source.pendingDesignerAddition = { lineId: request.lineId, designerId: request.designerId, reason: request.reason };
      } else {
        await assertWorkingEstimateReadyForRevision(before, request.lineId, session);
        await assertSalesEstimateRevisionScope(before, priced, request.lineId, session);
      }
      const customRate = request.proposedCustomUnitRatePaise;
      if (line.source === "configuration" && (customRate !== undefined || !isCustomCostLine(line))) {
        const sources = await resolveEstimatorCatalogueLines([line.mainLineId], session);
        const current = sources.get(line.mainLineId);
        if (!current || line.revisionId !== current.line.revisionId || line.sourceItemVersion !== current.line.itemVersion ||
          line.sourceRevisionVersion !== current.line.revisionVersion) throw stale();
        const locked = await AiEstimatorKnowledgeMainLineModel.updateOne(
          { _id: current.line.mainLineId, version: current.line.itemVersion },
          { $inc: { dependencyEpoch: 1 } }, { session, timestamps: false });
        if (!locked.matchedCount) throw stale();
        await fenceEstimateInHouseComponentReferences([line], sources, session);
        if (customRate === undefined) {
          const tier = estimatorCatalogueTierPricing(current.line, line.modeTier ?? "signature");
          if (!tier || !(line.pricingBasis === ESTIMATE_COMPONENT_PRICING_BASIS
            ? await currentEstimateComponentPricingMatches(line, current, session)
            : currentEstimateLineRateMatches(line, tier, current.line.uom.decimalScale))) throw stale();
        } else {
          if (line.customCostApproval?.decisionId !== requestId) throw stale();
          let selling: Row;
          try {
            selling = priceRevisionCustomConversion(line, customRate, current);
          } catch (error) {
            if (error instanceof ApiError) throw stale();
            throw error;
          }
          if (line.customCostApproval.sourceFingerprint !== revisionCustomPriceFingerprint(request.estimateId,
            { ...line, ...selling }, customRate)) throw stale();
        }
      }
      source.set(request.proposal);
      // The reviewed proposal omits the summary when the last PMC line switches off.
      source.pmcPaymentSummary = pmcPaymentSummary;
      source.version += 1;
      const lifecycle = source.estimation;
      if (!lifecycle || lifecycle.workflowVersion !== 3) throw stale();
      if (estimatePhysicalScopeChanged(before, priced)) lifecycle.designScopeRevision += 1;
      lifecycle.status = "draft";
      lifecycle.pricedRevision += 1;
      lifecycle.salesApproval = null;
      lifecycle.pendingReviewRoundId = null;
      source.designerDraftContext = undefined;
      source.salesRevisionRequest = undefined;
      decision.publicationEstimateVersion = source.version;
      await source.save({ session });
      await reconcileEstimateItemReviews(source.toObject(), session, actor.id);
    }
    const updated = await EstimateExistingItemRevisionModel.findOneAndUpdate({ ...filter, status: "pending", version: command.expectedVersion },
      { $set: decision, $inc: { version: 1 } }, { returnDocument: "after", session }).lean();
    if (!updated) throw stale();
    await services.audit.appendInMongoTransaction({
      actorId: actor.id, action: status === "approved" ? "estimate_existing_item_revision_approved" : "estimate_existing_item_revision_returned",
      entityType: "estimate", entityId: request.estimateId, occurredAt: reviewedAt.toISOString(), oldValues: { status: "pending" },
      newValues: { requestId, status, note: command.note, proposalDigest: request.proposalDigest }
    }, session);
    return updated;
  });
  if (result.status !== "approved") return toView(result);
  try {
    await services.publication.publishEstimateToClient({
      estimateId: result.estimateId, leadId: result.leadId, actorId: actor.id,
      expectedEstimateVersion: result.publicationEstimateVersion, expectedStatus: "draft",
      existingItemRevisionId: requestId, revisionReason: result.reason
    });
  } catch (error) {
    // A storage or publication preflight failure leaves the exact internal approval retryable.
    if (!(error instanceof ApiError) || error.status < 409 || error.status === 404) throw error;
    if (["ESTIMATE_CONFIGURATION_CHANGED", "ESTIMATE_CONFIGURATION_UNAVAILABLE", "ESTIMATE_REVISION_STALE"].includes(error.code)) {
      await EstimateExistingItemRevisionModel.updateOne({ ...filter, status: "approved", version: result.version },
        { $set: { status: "stale" }, $inc: { version: 1 } });
    }
  }
  const current = await EstimateExistingItemRevisionModel.findOne(filter).lean();
  return toView(current ?? result);
}

export async function requireExistingEstimateRevisionPublication(requestId: string, estimate: Row, actorId: string,
  session?: mongoose.ClientSession) {
  const query = EstimateExistingItemRevisionModel.findOne({ _id: requestId, estimateId: estimate._id, leadId: estimate.leadId,
    projectId: estimate.projectId, status: "approved", reviewerId: actorId, publicationEstimateVersion: estimate.version });
  if (session) query.session(session);
  const request = await query.lean();
  const projectQuery = ProjectModel.findById(estimate.projectId);
  if (session) projectQuery.session(session);
  const project = await projectQuery.lean();
  const userQuery = UserModel.exists({ _id: actorId, role: request?.approverRole, active: true, deletedAt: null });
  if (session) userQuery.session(session);
  if (!request || !sourceCurrent(request, estimate, project) || request.pricingDigest !== pricingDigest(estimate, request.changeKind) ||
    !await userQuery) throw stale();
  return {
    requestId, baselineRoundId: request.baselineRoundId, baselineVersion: request.baselineVersion,
    designerId: request.designerId, salesId: request.salesId, reviewerId: actorId, role: request.approverRole,
    estimateVersion: estimate.version, requirementsVersion: request.requirementsVersion, proposalDigest: request.proposalDigest
  };
}

export function validExistingRevisionSubmitter(round: Row, estimate: Row, project: Row | null): boolean {
  const proof = round.existingItemRevisionEvidence;
  const baseline = salesEstimateRevisionBaseline(estimate);
  return Boolean(proof?.requestId && baseline && proof.reviewerId === round.submittedById &&
    project?.primaryDesignerId === proof.designerId && estimate.designPlanDesignerId === proof.designerId &&
    project?.assignedEstimatorId === proof.salesId && estimate.ownerId === proof.salesId &&
    (proof.role === "super_admin" || proof.role === "estimator_sales" && proof.reviewerId === proof.salesId) &&
    proof.estimateVersion === round.estimateVersion && proof.requirementsVersion === round.requirementsVersion &&
    proof.baselineRoundId === baseline.reviewRoundId && proof.baselineVersion === baseline.estimateVersion);
}
