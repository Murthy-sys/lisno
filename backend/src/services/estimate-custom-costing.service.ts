import { randomUUID } from "node:crypto";
import mongoose, { type ClientSession } from "mongoose";
import type { CancelCustomCostingRequestInput, CustomCostingDecisionContext, CustomCostingDecisionSummary, CustomCostingHistoryPage, CustomCostingHistoryQuery, CustomCostingInboxItem,
  CustomCostingInboxPage, CustomCostingLine, CustomCostingPageQuery, CustomCostingRequest,
  CustomCostingRequestStatus, CustomCostingSuggestions, CustomCostingWorkspace, DecideCustomCostInput,
  DecideCustomCostingRequestInput, RequestCustomCostingInput, SaveCustomCostDraftInput } from "../contracts/estimate-custom-costing.js";
import { compareDesignerSuggestions, designerLanguage, designerLanguageMatch, designerLocationMatch, normalizeDesignerMatchText } from "../domain/designer-assignment.js";
import { customCostDigest, customCostInputsSchema, customCostInputsComplete, customCostRoundClosed, isCustomCostLine, clearCustomCostSelling } from "../domain/estimate-custom-costing.js";
import { parseScaledDecimal } from "../domain/ai-estimator-knowledge-calculation.js";
import { calculateDesignerCostingDuration } from "../domain/designer-custom-costing-duration.js";
import { estimateWorkingCopyEditable, isCollaborativeEstimate } from "../domain/estimation-lifecycle.js";
import { confirmedCity } from "../domain/procurement-city.js";
import { ApiError } from "../middleware/errors.js";
import { EstimateModel } from "../models/Estimate.js";
import { LeadModel } from "../models/Lead.js";
import { ProjectModel } from "../models/Project.js";
import { UserModel } from "../models/User.js";
import { EstimateCustomCostingModel } from "../models/EstimateCustomCosting.js";
import { EstimateCustomCostRequestModel } from "../models/EstimateCustomCostRequest.js";
import { EstimateCustomCostDecisionModel } from "../models/EstimateCustomCostDecision.js";
import { createMongoRepository } from "../repositories/mongo.js";
import type { AuditService } from "./audit.service.js";
import type { PublicUser } from "./auth.service.js";
import { assertEstimateEditable, fenceCollaborativeEstimate, requireEstimateStaffActor } from "./estimate-collaboration-policy.service.js";
import { assertNoDirectApprovedEstimateChanges } from "./estimate-existing-item-revision.service.js";
import { hasUnreleasedDesignerDraft } from "./estimate-designer-draft-visibility.js";
import { resolveEstimatorCatalogueLines } from "./estimator-catalogue.service.js";
import { approvedCustomCostSelling, calculateCustomCostSelling, customCostEstimateTotals, customCostPricingContext, customCostCurrentFields, type CustomCostSource } from "./estimate-custom-costing-pricing.js";
import { approvedRevisionCustomSelling, revisionCustomApprovalId } from "./estimate-revision-custom-pricing.service.js";
import { readWorkflowTimelineConfiguration } from "./workflow-timelines.service.js";
import { readCustomCostingHistory } from "./estimate-custom-costing-history.js";

type Row = Record<string, any>;
type InboxQuery = CustomCostingPageQuery & { status?: CustomCostingRequestStatus };
export interface EstimateCustomCostingService {
  workspace(actor: PublicUser, estimateId: string): Promise<CustomCostingWorkspace>;
  suggestions(actor: PublicUser, estimateId: string, query?: CustomCostingPageQuery): Promise<CustomCostingSuggestions>;
  createRequest(actor: PublicUser, estimateId: string, command: RequestCustomCostingInput): Promise<CustomCostingRequest>;
  cancelRequest(actor: PublicUser, estimateId: string, requestId: string, command: CancelCustomCostingRequestInput): Promise<CustomCostingRequest>;
  inbox(actor: PublicUser, query?: InboxQuery): Promise<CustomCostingInboxPage>;
  history(actor: PublicUser, query?: CustomCostingHistoryQuery): Promise<CustomCostingHistoryPage>;
  decideRequest(actor: PublicUser, requestId: string, command: DecideCustomCostingRequestInput): Promise<CustomCostingInboxItem>;
  saveDraft(actor: PublicUser, estimateId: string, lineId: string, command: SaveCustomCostDraftInput): Promise<CustomCostingWorkspace>;
  decideCost(actor: PublicUser, estimateId: string, lineId: string, command: DecideCustomCostInput): Promise<CustomCostingWorkspace>;
}

const missing = () => new ApiError(404, "CUSTOM_COSTING_NOT_FOUND", "Custom item costing is unavailable.");
const conflict = (message = "This costing assignment or item changed. Refresh it before continuing.") => new ApiError(409, "CUSTOM_COSTING_CONFLICT", message);
const forbidden = () => new ApiError(403, "FORBIDDEN", "Only the accepted Designer can perform this costing action.");
const iso = (value: unknown) => new Date(value as Date).toISOString();
const text = (value: unknown): string | null => typeof value === "string" && value.trim() ? value.trim() : null;
const range = (query: CustomCostingPageQuery = {}) => ({ limit: Math.min(100, Math.max(1, query.limit ?? 20)), offset: Math.max(0, query.offset ?? 0) });
const pagination = (query: CustomCostingPageQuery, total: number) => ({ ...range(query), total, hasMore: range(query).offset + range(query).limit < total });

interface Context { estimate: Row; lead: Row; project: Row | null; state: Row | null }
async function actorActive(actor: PublicUser, session?: ClientSession, personal = false) {
  if (personal && actor.role !== "designer") throw forbidden();
  if (!await UserModel.exists({ _id: actor.id, role: actor.role, active: true, deletedAt: null }).session(session ?? null)) throw forbidden();
}
async function context(estimateId: string, session?: ClientSession): Promise<Context> {
  const estimate = await EstimateModel.findById(estimateId).select("+lineItems.pmcMarginSnapshot +designerDraftContext").session(session ?? null).lean();
  if (!estimate || hasUnreleasedDesignerDraft(estimate)) throw missing();
  const [lead, project, state] = await Promise.all([
    LeadModel.findOne({ _id: estimate.leadId, ownerId: estimate.ownerId }).session(session ?? null).lean(),
    estimate.projectId ? ProjectModel.findById(estimate.projectId).session(session ?? null).lean() : null,
    EstimateCustomCostingModel.findById(estimateId).session(session ?? null).lean()
  ]);
  if (!lead || (lead.projectId ?? null) !== (estimate.projectId ?? null) || estimate.projectId && !project) throw missing();
  return { estimate, lead, project, state };
}
async function isEditor(actor: PublicUser, current: Context, session?: ClientSession): Promise<boolean> {
  try { await requireEstimateStaffActor(actor.id, current.estimate, session, actor.role); return true; }
  catch (error) { if (error instanceof ApiError && [403, 404].includes(error.status)) return false; throw error; }
}
async function requireEditor(actor: PublicUser, current: Context, session?: ClientSession) {
  await actorActive(actor, session);
  if (!await isEditor(actor, current, session)) throw missing();
}
function editable(current: Context) { return current.project?.status !== "completed" && estimateWorkingCopyEditable(current.estimate); }
function requireEditable(current: Context) {
  if (current.project?.status === "completed") throw conflict("Completed projects cannot receive new costing decisions.");
  assertEstimateEditable(current.estimate);
}
const measuredQuantityBlocker = "This quantity is calculated from measurements. Update the measurements in the estimate.";
function quantityIsMeasured(line: Row, source: CustomCostSource): boolean {
  return line.dimensionsMandatory === true || source.line.dimensionsMandatory;
}
function validateCustomCostQuantity(quantity: number, scale: number): void {
  try {
    const units = parseScaledDecimal(String(quantity), scale);
    if (units > 0n && units <= BigInt(Number.MAX_SAFE_INTEGER)) return;
  } catch {
    // Decimal shape and precision share the estimate quantity error.
  }
  throw new ApiError(400, "ESTIMATE_QUANTITY_INVALID", "Enter a positive quantity within the configured unit precision and estimate limits.");
}
const unavailableRequestSource = "Restore current Configuration for the selected Custom items before requesting Designer costing.";
function includedCustomLines(current: Context): Row[] {
  return current.estimate.lineItems.filter((line: Row) => line.included && isCustomCostLine(line));
}

async function customRequestSourceUnavailable(current: Context, session?: ClientSession): Promise<boolean> {
  const lines = includedCustomLines(current);
  const sources = await resolveEstimatorCatalogueLines(lines.map(line => line.mainLineId), session);
  return lines.some(line => !sources.has(line.mainLineId));
}
function scopeRevision(current: Context): string {
  return customCostDigest({ estimateId: String(current.estimate._id), projectId: current.estimate.projectId ?? null,
    ownerId: current.estimate.ownerId, phase: current.estimate.estimation?.phase ?? null,
    lines: current.estimate.lineItems.filter((line: Row) => line.included && isCustomCostLine(line)).map((line: Row) => ({
      id: line.id, roomId: line.roomId, mainLineId: line.mainLineId, uomId: line.uomId, specification: line.specification,
      quantity: line.quantity, dimensions: line.dimensions, pricingMode: line.pricingMode, modeTier: line.modeTier,
      selectedInHouseComponentIds: line.selectedInHouseComponentIds
    })).sort((a: Row, b: Row) => a.id.localeCompare(b.id)) });
}
async function lock(current: Context, session: ClientSession) {
  await fenceCollaborativeEstimate(current.estimate, session);
  const updated = await EstimateModel.updateOne({ _id: current.estimate._id, version: current.estimate.version },
    { $inc: { procurementSourceEpoch: 1 } }, { session, timestamps: false });
  if (!updated.matchedCount) throw conflict();
  await EstimateCustomCostingModel.updateOne({ _id: current.estimate._id }, { $inc: { fenceEpoch: 1 },
    $setOnInsert: { assignmentVersion: 0, lines: [], requestId: null, designerId: null, designerName: null, acceptedAt: null } }, { session, upsert: true });
}
async function transaction<T>(work: (session: ClientSession) => Promise<T>): Promise<T> {
  const session = await mongoose.startSession();
  try { let result!: T; await session.withTransaction(async () => { await createMongoRepository(session).coordinateAuthorizationMutation(); result = await work(session); }); return result; }
  catch (error) { if ((error as { code?: unknown }).code === 11000) throw conflict("A competing request or costing command already exists. Refresh and retry."); throw error; }
  finally { await session.endSession(); }
}
function requestSummary(request: Row, canCancel = false): CustomCostingRequest {
  return { id: String(request._id), estimateId: String(request.estimateId), projectId: request.projectId ?? null,
    projectName: request.safePreview.projectName, designer: { id: request.designerId, name: request.designerName },
    status: request.status, version: request.version, createdAt: iso(request.createdAt), decidedAt: request.decidedAt ? iso(request.decidedAt) : null,
    note: request.note ?? null, closureReason: request.closureReason ?? null, canCancel: canCancel && request.status === "pending" };
}
function preview(current: Context) {
  const lines = current.estimate.lineItems.filter((line: Row) => line.included && isCustomCostLine(line));
  return { projectName: String(current.project?.name ?? current.lead.projectName), projectLocation: text(current.project?.location ?? current.lead.location),
    preferredLanguage: designerLanguage(current.lead.preferredLanguage), scopeSummary: { itemCount: lines.length, roomCount: new Set(lines.map((line: Row) => line.roomId)).size } };
}
function decisionSummary(decision: Row): CustomCostingDecisionSummary {
  return { id: String(decision._id), action: decision.action, designer: { id: decision.designerId, name: decision.designerName },
    occurredAt: iso(decision.occurredAt), note: decision.note ?? null, sourceFingerprint: decision.sourceFingerprint };
}

async function currentLineReview(current: Context, line: Row, source: CustomCostSource | undefined,
  decision: Row | null, session?: ClientSession) {
  const estimateId = String(current.estimate._id);
  const working = current.state?.lines?.find((row: Row) => row.lineId === line.id);
  let fingerprint = customCostDigest({ estimateId, lineId: line.id, unavailable: true });
  let components: CustomCostingLine["components"] = [], blockers: string[] = [], selling: Row | null = null;
  try {
    if (!source) throw conflict("Current Main Line Configuration is unavailable.");
    if (revisionCustomApprovalId(line)) {
      selling = await approvedRevisionCustomSelling(estimateId, line, source, session);
      if (selling) fingerprint = line.customCostApproval.sourceFingerprint;
      else blockers.push("The reviewed Custom price no longer matches this item and its Configuration.");
    } else {
      const pricing = await customCostPricingContext(estimateId, line, source, session);
      fingerprint = pricing.fingerprint; components = pricing.components;
      selling = await approvedCustomCostSelling(estimateId, line, pricing, session);
    }
  } catch (error) { if (!(error instanceof ApiError)) throw error; blockers.push(error.message); }
  const closed = customCostRoundClosed({ hasCurrentApproval: !!selling, sourceFingerprint: fingerprint,
    assignmentVersion: current.state?.assignmentVersion ?? 0, workingDecisionId: working?.decisionId ?? null,
    decision: decision as Parameters<typeof customCostRoundClosed>[0]["decision"] });
  return { working, fingerprint, components, blockers, selling, closed };
}

async function costingReviewStatus(current: Context, session?: ClientSession, unpricedLines?: Set<string>): Promise<boolean> {
  if (!editable(current)) return false;
  const lines: Row[] = current.estimate.lineItems.filter((line: Row) => line.included && isCustomCostLine(line));
  if (!lines.length) return false;
  const decisionIds = (current.state?.lines ?? []).flatMap((row: Row) => row.decisionId ? [row.decisionId] : []);
  const [sources, decisions] = await Promise.all([
    resolveEstimatorCatalogueLines([...new Set<string>(lines.map(line => line.mainLineId))], session),
    EstimateCustomCostDecisionModel.find({ estimateId: current.estimate._id, _id: { $in: decisionIds } }).session(session ?? null).lean()
  ]);
  const byId = new Map(decisions.map(decision => [String(decision._id), decision]));
  let unfinished = false;
  for (const line of lines) {
    const working = current.state?.lines?.find((row: Row) => row.lineId === line.id);
    const review = await currentLineReview(current, line, sources.get(line.mainLineId), byId.get(working?.decisionId) ?? null, session);
    if (!review.selling) unpricedLines?.add(line.id);
    if (!review.closed) {
      if (!unpricedLines) return true;
      unfinished = true;
    }
  }
  return unfinished;
}

export function createEstimateCustomCostingService(input: { audit: AuditService; now?: () => Date }): EstimateCustomCostingService {
  const now = input.now ?? (() => new Date());
  async function inboxItem(request: Row, actor: PublicUser, session?: ClientSession,
    loadConfiguration?: () => ReturnType<typeof readWorkflowTimelineConfiguration>): Promise<CustomCostingInboxItem> {
    const { canCancel: _cancel, ...summary } = requestSummary(request);
    let canDecide = false, canOpenWorkspace = false, blockedReason: string | null = null;
    let projectLocation = request.safePreview.projectLocation;
    let preferredLanguage = request.safePreview.preferredLanguage;
    let mainLines: CustomCostingInboxItem["mainLines"];
    let projectDuration: CustomCostingInboxItem["projectDuration"];
    try {
      const current = await context(request.estimateId, session);
      canDecide = request.status === "pending" && editable(current) && scopeRevision(current) === request.sourceRevision &&
        (current.state?.assignmentVersion ?? 0) === request.assignmentVersion;
      const currentAssignment = request.status === "accepted" && current.state?.designerId === actor.id &&
        current.state?.requestId === request._id;
      // A request accepted before project creation can follow its own estimate when
      // context() has verified the current lead and project linkage.
      const sameProject = (request.projectId ?? null) === (current.estimate.projectId ?? null);
      const acceptedBeforeProjectLink = currentAssignment && request.projectId == null && current.project !== null;
      const canReadDetails = loadConfiguration && (sameProject || acceptedBeforeProjectLink) && (canDecide || currentAssignment);
      const unpricedLines = canReadDetails ? new Set<string>() : undefined;
      const unfinished = currentAssignment || canReadDetails ? await costingReviewStatus(current, session, unpricedLines) : false;
      canOpenWorkspace = currentAssignment && unfinished;
      if (canReadDetails && unpricedLines) {
        projectLocation = text(current.project?.location) ?? text(current.lead.location) ??
          text(current.project?.cityName) ?? text(current.lead.cityName) ?? projectLocation;
        preferredLanguage = designerLanguage(current.lead.preferredLanguage) ?? preferredLanguage;
        const selectedMainLines: Row[] = current.estimate.lineItems.filter((line: Row) =>
          line.included && text(line.mainLineId) && Number.isFinite(line.quantity) && line.quantity >= 0);
        const missingNameIds = [...new Set<string>(selectedMainLines.filter(line => !text(line.mainLineName)).map(line => line.mainLineId))];
        const currentSources = missingNameIds.length ? await resolveEstimatorCatalogueLines(missingNameIds, session) : undefined;
        mainLines = selectedMainLines.flatMap(line => {
          const name = text(line.mainLineName) ?? text(currentSources?.get(line.mainLineId)?.line.name);
          return name ? [{ name, quantity: line.quantity }] : [];
        });
        const lineItems = current.estimate.lineItems.map((line: Row) => unpricedLines.has(line.id) ? clearCustomCostSelling(line) : line);
        projectDuration = calculateDesignerCostingDuration({ lineItems }, await loadConfiguration());
      }
      if (request.status === "pending" && !canDecide) blockedReason = "The estimate or assignment changed. Ask for a new costing request.";
      if (request.status === "accepted" && !canOpenWorkspace) blockedReason = "No costing action is currently required. Recorded decisions remain in Cost approval history.";
    } catch (error) { if (!(error instanceof ApiError)) throw error; blockedReason = "This estimate is no longer available."; }
    return { ...summary, projectLocation, preferredLanguage,
      ...(mainLines ? { mainLines, projectDuration } : {}),
      scopeSummary: request.safePreview.scopeSummary, canDecide, canOpenWorkspace, blockedReason };
  }
  async function workspace(actor: PublicUser, estimateId: string): Promise<CustomCostingWorkspace> {
    await actorActive(actor);
    const current = await context(estimateId);
    const editor = await isEditor(actor, current);
    const assignee = actor.role === "designer" && current.state?.designerId === actor.id;
    if (!editor && !assignee) throw missing();
    const canReadCosts = assignee || actor.role === "super_admin";
    const savedLines: Row[] = current.estimate.lineItems.filter(isCustomCostLine);
    const [sources, requests, decisions] = await Promise.all([
      resolveEstimatorCatalogueLines(savedLines.map(line => line.mainLineId)),
      EstimateCustomCostRequestModel.find({ estimateId }).sort({ createdAt: -1, _id: 1 }).lean(),
      EstimateCustomCostDecisionModel.find({ estimateId, action: { $ne: "draft_saved" } }).sort({ occurredAt: -1, lineVersion: -1, _id: 1 }).lean()
    ]);
    const lines: CustomCostingLine[] = [];
    for (const line of savedLines) {
      const workingDecisionId = current.state?.lines?.find((row: Row) => row.lineId === line.id)?.decisionId;
      const history = decisions.filter(row => row.lineId === line.id).map(decisionSummary);
      const source = sources.get(line.mainLineId);
      const { working, fingerprint, components, blockers, selling, closed } = await currentLineReview(current, line,
        source, decisions.find(row => String(row._id) === workingDecisionId) ?? null);
      const state: CustomCostingLine["state"] = !line.included ? "not_required" : selling ? "approved" :
        working && working.sourceFingerprint !== fingerprint || line.customCostApproval ? "stale" :
        closed ? "changes_requested" :
        working?.costs ? "cost_draft" : current.state?.designerId ? "awaiting_cost" :
        requests.some(row => row.status === "pending") ? "awaiting_designer_acceptance" : "awaiting_assignment";
      const canAct = assignee && editable(current) && line.included && blockers.length === 0 && !closed;
      if (closed && !selling) blockers.push("Changes were requested. Revised scope or a new accepted costing assignment is required before another decision.");
      lines.push({ lineId: line.id, roomId: line.roomId ?? null, roomName: line.roomName, mainLineId: line.mainLineId,
        name: sources.get(line.mainLineId)?.line.name ?? line.mainLineName, specification: line.specification ?? null,
        unit: line.unit, quantity: line.quantity,
        canEditQuantity: canAct && !!source && !quantityIsMeasured(line, source),
        ...(source ? { quantityDecimalScale: source.line.uom.decimalScale,
          ...(quantityIsMeasured(line, source) ? { quantityEditBlocker: measuredQuantityBlocker } : {}) } : {}),
        pricingMode: line.pricingMode ?? null, modeTier: line.modeTier ?? null,
        included: !!line.included, state, sourceFingerprint: fingerprint, version: working?.version ?? 0, components,
        draft: canReadCosts ? working?.costs ?? null : null, unitRatePaise: selling?.pmcMarginSnapshot?.vendorUnitRatePaise ?? selling?.ratePaise ?? null,
        amountPaise: selling?.pmcMarginSnapshot?.vendorAmountPaise ?? selling?.amountPaise ?? null,
        latestDecision: history[0] ?? null, history, canSave: canAct, canApprove: canAct && !!working?.costs && customCostInputsComplete(working.costs) && working.sourceFingerprint === fingerprint,
        canRequestChanges: canAct, blockers });
    }
    const requiredCount = lines.filter(line => line.included).length;
    const unavailableSource = savedLines.some(line => line.included && !sources.has(line.mainLineId));
    const approvedCount = lines.filter(line => line.included && line.state === "approved").length;
    const blockers = requiredCount === approvedCount ? [] : ["The Designer must approve the current cost of every included Custom item before sending."];
    if (unavailableSource) blockers.push(unavailableRequestSource);
    if (!editable(current)) blockers.push(current.project?.status === "completed" ? "This project is completed." : "Open the estimate for editing before changing custom costs.");
    return { estimateId, leadId: String(current.estimate.leadId), projectId: current.estimate.projectId ?? null,
      projectName: preview(current).projectName, estimateVersion: current.estimate.version, assignmentVersion: current.state?.assignmentVersion ?? 0,
      sourceRevision: scopeRevision(current), serverNow: now().toISOString(), assignment: current.state?.designerId ? {
        requestId: current.state.requestId, designer: { id: current.state.designerId, name: current.state.designerName }, acceptedAt: iso(current.state.acceptedAt) } : null,
      requests: requests.map(row => requestSummary(row, editor && editable(current))), lines, requiredCount, approvedCount,
      readyToSend: requiredCount === approvedCount, canRequestDesigner: editor && editable(current) && requiredCount > 0 && !unavailableSource, canReadCosts, blockers };
  }
  async function lineMutation(actor: PublicUser, estimateId: string, lineId: string, command: SaveCustomCostDraftInput | DecideCustomCostInput,
    action: "draft_saved" | "approved" | "changes_requested") {
    await transaction(async session => {
      await actorActive(actor, session, true);
      const current = await context(estimateId, session);
      if (current.state?.designerId !== actor.id) throw missing();
      const digest = customCostDigest({ action, command });
      const replay = await EstimateCustomCostDecisionModel.findOne({ estimateId, lineId, designerId: actor.id, idempotencyKey: command.idempotencyKey }).session(session).lean();
      if (replay) { if (replay.payloadDigest !== digest) throw conflict("This retry key was used for a different costing command."); return; }
      requireEditable(current);
      await lock(current, session);
      if (current.state.assignmentVersion !== command.expectedAssignmentVersion) throw conflict();
      const line: Row | undefined = current.estimate.lineItems.find((item: Row) => item.id === lineId && item.included && isCustomCostLine(item));
      if (!line) throw missing();
      const working = current.state.lines?.find((item: Row) => item.lineId === lineId);
      if ((working?.version ?? 0) !== command.expectedLineVersion) throw conflict();
      const source = (await resolveEstimatorCatalogueLines([line.mainLineId], session)).get(line.mainLineId);
      if (!source) throw conflict("Current Configuration is unavailable.");
      let pricing = await customCostPricingContext(estimateId, line, source, session, true);
      if (pricing.fingerprint !== command.expectedSourceFingerprint) throw conflict("This item's scope or pricing rules changed. Review its current inputs.");
      const [currentApproval, priorDecision] = await Promise.all([
        approvedCustomCostSelling(estimateId, line, pricing, session),
        working?.decisionId ? EstimateCustomCostDecisionModel.findOne({ _id: working.decisionId, estimateId, lineId }).session(session).lean() : null
      ]);
      if (customCostRoundClosed({ hasCurrentApproval: !!currentApproval, sourceFingerprint: pricing.fingerprint,
        assignmentVersion: current.state.assignmentVersion, workingDecisionId: working?.decisionId ?? null, decision: priorDecision })) {
        throw conflict("This costing review is complete. Its recorded decision is read-only until a new review is required.");
      }
      if (action === "changes_requested" && command.costs !== undefined) {
        throw new ApiError(400, "VALIDATION_ERROR", "Costs can only be submitted when approving.");
      }
      const costs = command.costs !== undefined ? customCostInputsSchema.parse(command.costs) : working?.costs ?? null;
      if (costs && (line.pricingMode === "in_house" ? costs.kind !== "components" || costs.components.length !== pricing.components.length || costs.components.some((item: Row) => !pricing.components.some(component => component.id === item.componentId)) : costs.kind !== "unit")) throw conflict("Cost inputs do not match the selected pricing mode and components.");
      if (action === "approved" && (!costs || command.costs === undefined && working?.sourceFingerprint !== pricing.fingerprint)) throw conflict("Save the current base costs before approving this item.");
      const note = "decision" in command && (action === "changes_requested" || action === "approved" && command.costs !== undefined)
        ? command.note?.trim() || null : null;
      if (action === "changes_requested" && !note) throw new ApiError(400, "CUSTOM_COST_NOTE_REQUIRED", "Explain what needs to change.");
      const quantity = "quantity" in command ? command.quantity : undefined;
      if (quantity !== undefined && (action !== "approved" || command.costs === undefined)) {
        throw new ApiError(400, "VALIDATION_ERROR", "Quantity can only be submitted with a new approved cost.");
      }
      const quantityChanged = quantity !== undefined && quantity !== line.quantity;
      if (quantityChanged && quantityIsMeasured(line, source)) throw conflict(measuredQuantityBlocker);
      if (quantity !== undefined) validateCustomCostQuantity(quantity, source.line.uom.decimalScale);
      const pricedLine = quantityChanged ? { ...line, quantity } : line;
      if (quantityChanged) pricing = await customCostPricingContext(estimateId, pricedLine, source, session);
      const at = now(), decisionId = `custom-cost-decision-${randomUUID()}`;
      const selling = action === "approved" ? calculateCustomCostSelling(pricedLine, pricing, costs!) : null;
      const decisionContext: CustomCostingDecisionContext | null = action === "draft_saved" ? null : {
        requestId: current.state.requestId, projectId: current.estimate.projectId ?? null, projectName: preview(current).projectName,
        itemName: source.line.name, roomName: line.roomName ?? null, quantity: pricedLine.quantity, unit: source.line.uom.name,
        pricingMode: line.pricingMode, modeTier: pricing.modeTier, components: pricing.components.map(row => ({ id: row.id, name: row.name })),
        itemNameProvenance: "recorded", roomNameProvenance: line.roomName ? "recorded" : "unavailable"
      };
      const lineItems = current.estimate.lineItems.map((item: Row) => item.id !== lineId ? item : { ...clearCustomCostSelling(pricedLine), ...customCostCurrentFields(source),
        ...(selling ? { ...selling, rateSource: "designer_approved", customCostApproval: { decisionId, sourceFingerprint: pricing.fingerprint } } : {}) });
      await assertNoDirectApprovedEstimateChanges(current.estimate, { lineItems }, session);
      await EstimateCustomCostDecisionModel.create([{ _id: decisionId, estimateId, lineId, roomId: line.roomId, mainLineId: line.mainLineId,
        assignmentVersion: current.state.assignmentVersion, lineVersion: command.expectedLineVersion + 1,
        designerId: actor.id, designerName: actor.name, action, sourceFingerprint: pricing.fingerprint, costs, selling, context: decisionContext, note,
        idempotencyKey: command.idempotencyKey, payloadDigest: digest, occurredAt: at }], { session });
      const nextWorking = { lineId, version: command.expectedLineVersion + 1, sourceFingerprint: pricing.fingerprint, costs,
        decisionId, updatedById: actor.id, updatedAt: at };
      const nextLines = [...(current.state.lines ?? []).filter((item: Row) => item.lineId !== lineId), nextWorking];
      await EstimateCustomCostingModel.updateOne({ _id: estimateId, assignmentVersion: current.state.assignmentVersion, designerId: actor.id }, { $set: { lines: nextLines } }, { session, runValidators: true });
      const fields = customCostEstimateTotals(lineItems);
      if (quantityChanged && isCollaborativeEstimate(current.estimate)) {
        fields["estimation.designScopeRevision"] = current.estimate.estimation.designScopeRevision + 1;
      }
      if (current.estimate.estimation?.workflowVersion === 3) {
        fields["estimation.pricedRevision"] = current.estimate.estimation.pricedRevision + 1;
        fields["estimation.salesApproval"] = null;
        if (quantityChanged) fields["estimation.pendingReviewRoundId"] = null;
      }
      const clearPaymentSummary = fields.pmcPaymentSummary === undefined;
      if (clearPaymentSummary) delete fields.pmcPaymentSummary;
      const saved = await EstimateModel.updateOne({ _id: estimateId, version: current.estimate.version }, {
        $set: fields, $inc: { version: 1 }, ...(clearPaymentSummary ? { $unset: { pmcPaymentSummary: "" } } : {})
      }, { session, runValidators: true });
      if (!saved.matchedCount) throw conflict();
      await input.audit.appendInMongoTransaction({ actorId: actor.id,
        action: action === "approved" ? "estimate_custom_cost_approved" : action === "changes_requested" ? "estimate_custom_cost_changes_requested" : "estimate_custom_cost_draft_saved",
        entityType: "estimate", entityId: estimateId, occurredAt: at.toISOString(),
        newValues: { lineId, decisionId, sourceFingerprint: pricing.fingerprint, assignmentVersion: current.state.assignmentVersion,
          ...(quantityChanged ? { previousQuantity: line.quantity, quantity: pricedLine.quantity } : {}) }, reason: note }, session);
    });
    return workspace(actor, estimateId);
  }
  return {
    workspace,
    async suggestions(actor, estimateId, query = {}) {
      const current = await context(estimateId); await requireEditor(actor, current);
      const canManage = editable(current) && includedCustomLines(current).length > 0;
      const unavailableSource = canManage && await customRequestSourceUnavailable(current);
      const blockedReason = !canManage ? "Save an editable estimate with included Custom items first." :
        unavailableSource ? unavailableRequestSource : null;
      const available = blockedReason === null;
      const [designers, counts, pending] = await Promise.all([
        UserModel.find({ role: "designer", active: true, deletedAt: null }).select({ _id: 1, name: 1, location: 1, languagesKnown: 1, preferredLanguage: 1 }).lean(),
        ProjectModel.aggregate<{ _id: string; count: number }>([
          { $match: { status: { $ne: "completed" } } },
          { $project: { ids: { $setUnion: [{ $ifNull: ["$assignedDesignerIds", []] }, { $ifNull: ["$secondaryDesignerIds", []] }, { $cond: [{ $ne: [{ $ifNull: ["$primaryDesignerId", null] }, null] }, ["$primaryDesignerId"], []] }] } } },
          { $unwind: "$ids" }, { $match: { ids: { $ne: "" } } }, { $group: { _id: "$ids", count: { $sum: 1 } } }
        ]),
        EstimateCustomCostRequestModel.find({ estimateId, status: "pending" }).sort({ createdAt: -1, _id: 1 }).lean()
      ]);
      const workload = new Map(counts.map(row => [row._id, row.count]));
      const language = designerLanguage(current.lead.preferredLanguage);
      const location = text(current.project?.location ?? current.lead.location);
      let city: string | null = null;
      try { const value = current.project ?? current.lead; const known = confirmedCity(value.cityName); if (known?.key === value.cityKey) city = known?.name ?? null; } catch { /* Unknown is an explicit match state. */ }
      const items = designers.map(designer => {
        const id = String(designer._id);
        const reason = blockedReason ?? (id === current.state?.designerId ? "This Designer is already assigned for costing." : pending.some(row => row.designerId === id) ? "A costing request is already pending." : null);
        const known = (designer.languagesKnown as unknown[] ?? []).map(designerLanguage).filter((value): value is NonNullable<typeof value> => value !== null);
        return { id, name: String(designer.name), activeProjectCount: workload.get(id) ?? 0, languagesKnown: known,
          preferredLanguage: designerLanguage(designer.preferredLanguage), location: text(designer.location),
          languageMatch: designerLanguageMatch(language, designer.preferredLanguage, known), locationMatch: designerLocationMatch(designer.location, location, city),
          eligible: reason === null, blockedReason: reason };
      }).filter(designer => !query.search || normalizeDesignerMatchText(designer.name).includes(normalizeDesignerMatchText(query.search))).sort(compareDesignerSuggestions);
      const page = range(query);
      return { estimateId, sourceRevision: scopeRevision(current), assignmentVersion: current.state?.assignmentVersion ?? 0,
        projectPreferredLanguage: language, projectLocation: location, projectCity: city,
        currentDesigner: current.state?.designerId ? { id: current.state.designerId, name: current.state.designerName } : null,
        pendingRequests: pending.map(row => requestSummary(row, canManage)), canRequest: available, blockedReason,
        items: items.slice(page.offset, page.offset + page.limit), pagination: pagination(query, items.length) };
    },
    async createRequest(actor, estimateId, command) {
      return transaction(async session => {
        const current = await context(estimateId, session); await requireEditor(actor, current, session);
        const digest = customCostDigest(command);
        const replay = await EstimateCustomCostRequestModel.findOne({ estimateId, proposedById: actor.id, createIdempotencyKey: command.idempotencyKey }).session(session).lean();
        if (replay) { if (replay.createPayloadDigest !== digest) throw conflict("This retry key was used for a different request."); return requestSummary(replay, editable(current)); }
        requireEditable(current); await lock(current, session);
        if (scopeRevision(current) !== command.expectedSourceRevision || (current.state?.assignmentVersion ?? 0) !== command.expectedAssignmentVersion) throw conflict();
        if (includedCustomLines(current).length === 0) throw conflict("There are no included Custom items to review.");
        if (await customRequestSourceUnavailable(current, session)) throw conflict(unavailableRequestSource);
        const designer = await UserModel.findOne({ _id: command.designerId, role: "designer", active: true, deletedAt: null }).session(session).lean();
        if (!designer || current.state?.designerId === command.designerId) throw conflict("Choose an available Designer who is not already assigned.");
        const at = now(), request = { _id: `custom-cost-request-${randomUUID()}`, estimateId, projectId: current.estimate.projectId ?? null,
          designerId: command.designerId, designerName: String(designer.name), proposedById: actor.id, sourceRevision: command.expectedSourceRevision,
          assignmentVersion: command.expectedAssignmentVersion, safePreview: preview(current), status: "pending", version: 1,
          createIdempotencyKey: command.idempotencyKey, createPayloadDigest: digest, createdAt: at };
        await EstimateCustomCostRequestModel.create([request], { session });
        await input.audit.appendInMongoTransaction({ actorId: actor.id, action: "estimate_custom_cost_request_created", entityType: "estimate", entityId: estimateId,
          occurredAt: at.toISOString(), newValues: { requestId: request._id, designerId: command.designerId } }, session);
        return requestSummary(request, true);
      });
    },
    async cancelRequest(actor, estimateId, requestId, command) {
      return transaction(async session => {
        const current = await context(estimateId, session); await requireEditor(actor, current, session);
        const request = await EstimateCustomCostRequestModel.findOne({ _id: requestId, estimateId }).session(session).lean();
        if (!request) throw missing();
        const digest = customCostDigest({ action: "cancel", command });
        if (request.decidedById === actor.id && request.decisionIdempotencyKey === command.idempotencyKey) {
          if (request.decisionPayloadDigest !== digest) throw conflict(); return requestSummary(request);
        }
        requireEditable(current); await lock(current, session);
        if (request.status !== "pending" || request.version !== command.expectedVersion) throw conflict();
        const at = now();
        const next = await EstimateCustomCostRequestModel.findOneAndUpdate({ _id: requestId, status: "pending", version: command.expectedVersion },
          { $set: { status: "cancelled", closureReason: "cancelled_by_requester", decidedAt: at, decidedById: actor.id, decisionIdempotencyKey: command.idempotencyKey, decisionPayloadDigest: digest }, $inc: { version: 1 } },
          { session, returnDocument: "after", runValidators: true }).lean();
        if (!next) throw conflict();
        await input.audit.appendInMongoTransaction({ actorId: actor.id, action: "estimate_custom_cost_request_cancelled", entityType: "estimate", entityId: estimateId,
          occurredAt: at.toISOString(), newValues: { requestId } }, session);
        return requestSummary(next);
      });
    },
    async inbox(actor, query = {}) {
      await actorActive(actor, undefined, true);
      const filter = { designerId: actor.id, status: query.status ?? { $in: ["pending", "accepted"] } };
      const page = range(query);
      let configuration: ReturnType<typeof readWorkflowTimelineConfiguration> | undefined;
      const loadConfiguration = () => configuration ??= readWorkflowTimelineConfiguration(createMongoRepository());
      if (query.status) {
        const [requests, total] = await Promise.all([
          EstimateCustomCostRequestModel.find(filter).sort({ createdAt: -1, _id: 1 }).skip(page.offset).limit(page.limit).lean(),
          EstimateCustomCostRequestModel.countDocuments(filter)
        ]);
        return { items: await Promise.all(requests.map(request => inboxItem(request, actor, undefined, loadConfiguration))), pagination: pagination(query, total) };
      }
      // Completion depends on current scope/Configuration. Scan bounded request batches, retaining
      // only the requested active page, rather than filtering an already paginated database result.
      const items: CustomCostingInboxItem[] = [];
      let total = 0, after: { createdAt: Date; id: string } | null = null;
      while (true) {
        const batch: Row[] = await EstimateCustomCostRequestModel.find({ ...filter, ...(after ? { $or: [
          { createdAt: { $lt: after.createdAt } }, { createdAt: after.createdAt, _id: { $gt: after.id } }
        ] } : {}) }).sort({ createdAt: -1, _id: 1 }).limit(50).lean();
        for (const request of batch) {
          const item = await inboxItem(request, actor, undefined, loadConfiguration);
          if (item.status !== "pending" && !item.canOpenWorkspace) continue;
          if (total >= page.offset && items.length < page.limit) items.push(item);
          total += 1;
        }
        if (batch.length < 50) break;
        const last = batch[batch.length - 1]!;
        after = { createdAt: last.createdAt, id: String(last._id) };
      }
      return { items, pagination: pagination(query, total) };
    },
    async history(actor, query = {}) {
      await actorActive(actor, undefined, true);
      return readCustomCostingHistory(actor.id, query);
    },
    async decideRequest(actor, requestId, command) {
      return transaction(async session => {
        await actorActive(actor, session, true);
        const request = await EstimateCustomCostRequestModel.findOne({ _id: requestId, designerId: actor.id }).session(session).lean();
        if (!request) throw missing();
        const digest = customCostDigest(command);
        if (request.decidedById === actor.id && request.decisionIdempotencyKey === command.idempotencyKey) {
          if (request.decisionPayloadDigest !== digest) throw conflict(); return inboxItem(request, actor, session);
        }
        if (request.status !== "pending" || request.version !== command.expectedVersion) throw conflict();
        const current = await context(request.estimateId, session); requireEditable(current); await lock(current, session);
        if (command.decision === "accept") {
          if ((current.state?.assignmentVersion ?? 0) !== request.assignmentVersion || scopeRevision(current) !== request.sourceRevision) throw conflict();
          const proposer = await UserModel.findOne({ _id: request.proposedById, active: true, deletedAt: null }).session(session).lean();
          if (!proposer || !await isEditor({ id: String(proposer._id), role: proposer.role } as PublicUser, current, session)) throw conflict("The requesting editor changed. Ask for a new costing request.");
        }
        const at = now(), status = command.decision === "accept" ? "accepted" : "declined";
        const next = await EstimateCustomCostRequestModel.findOneAndUpdate({ _id: requestId, status: "pending", version: command.expectedVersion },
          { $set: { status, decidedAt: at, decidedById: actor.id, decisionIdempotencyKey: command.idempotencyKey, decisionPayloadDigest: digest,
            note: command.decision === "decline" ? command.note?.trim() || null : null }, $inc: { version: 1 } }, { session, returnDocument: "after", runValidators: true }).lean();
        if (!next) throw conflict();
        if (command.decision === "accept") {
          await EstimateCustomCostingModel.updateOne({ _id: request.estimateId, assignmentVersion: request.assignmentVersion },
            { $set: { requestId, designerId: actor.id, designerName: actor.name, acceptedAt: at }, $inc: { assignmentVersion: 1 } }, { session, runValidators: true });
          await EstimateCustomCostRequestModel.updateMany({ estimateId: request.estimateId, status: "pending" },
            { $set: { status: "cancelled", closureReason: "assigned_elsewhere", decidedAt: at, decidedById: actor.id }, $inc: { version: 1 } }, { session });
          if (current.state?.requestId) await EstimateCustomCostRequestModel.updateOne({ _id: current.state.requestId, status: "accepted" },
            { $set: { status: "cancelled", closureReason: "reassigned" }, $inc: { version: 1 } }, { session });
        }
        await input.audit.appendInMongoTransaction({ actorId: actor.id, action: "estimate_custom_cost_request_decided", entityType: "estimate", entityId: request.estimateId,
          occurredAt: at.toISOString(), newValues: { requestId, status, designerId: actor.id } }, session);
        return inboxItem(next, actor, session);
      });
    },
    saveDraft: (actor, estimateId, lineId, command) => lineMutation(actor, estimateId, lineId, command, "draft_saved"),
    decideCost: (actor, estimateId, lineId, command) => lineMutation(actor, estimateId, lineId, command, command.decision === "approve" ? "approved" : "changes_requested")
  };
}
