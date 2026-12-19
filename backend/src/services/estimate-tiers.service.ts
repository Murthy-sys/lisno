import { reconcileEstimateItemReviews, unapprovedEstimatePriceIds } from "./estimate-item-reviews.service.js";
import { assertNoDirectApprovedEstimateChanges } from "./estimate-existing-item-revision.service.js";
import { designerDraftRecoveryRequired, hasUnreleasedDesignerDraft, readSharedEstimateWithoutDesignerDraft } from "./estimate-designer-draft-visibility.js";
import { proposalValidityDate, PROPOSAL_VALIDITY_DAYS } from "../domain/estimate-proposal.js";
import { approvedRevisionCustomSelling, revisionCustomApprovalId } from "./estimate-revision-custom-pricing.service.js";
import { isCustomCostLine } from "../domain/estimate-custom-costing.js";
import { assertCurrentPmcDraftBasis, normalizeCustomCostLine, customCostEstimateTotals, customCostCurrentFields, customCostPricingContext, approvedCustomCostSelling } from "./estimate-custom-costing-pricing.js";
import { buildEstimatePmcPayments, estimatePmcPaymentsAreValid, readEstimatePmcPaymentSplit, readEstimatePmcPaymentSummary } from "../domain/estimate-pmc-payment-split.js";
import { toEstimateAggregatePricing } from "../domain/estimate-aggregate-pricing.js";
import { projectEstimateInHouseResponse } from "./estimate-in-house-presentation.js";
import { calculateEstimatePmcPayable } from "../domain/estimate-pmc-payable.js";
import { allocateEstimatePayables } from "../domain/estimate-gst-presentation.js";
import { recordedEstimateGrossRate } from "./estimate-pdf-pricing.js";
import { calculateEstimateTotal } from "../domain/estimate-total-rounding.js";
import { ESTIMATE_COMPONENT_PRICING_BASIS, estimateComponentLineAmountIsValid } from "../domain/estimate-component-pricing.js";
import { readProjectNumbers } from "./project-number-read.service.js";
import { calculateEstimateComponentPricing, readCurrentEstimateComponentConfiguration, resolveEstimateComponentPricing, resolveEstimateInHouseSelection, currentEstimateComponentPricingMatches } from "./estimate-component-pricing.service.js";
import mongoose, { type ClientSession } from "mongoose";
import { z } from "zod";
import { canonicalEstimateDimensions, calculateDimensionQuantity, estimateDimensionRulesEqual, estimateLineDimensionsValid, readEstimateDimensionRule, ESTIMATE_DIMENSION_INPUT_UNITS, ESTIMATE_DIMENSION_QUANTITY_UNITS } from "../domain/estimate-dimensions.js";
import { KNOWLEDGE_MODE_TIERS, type KnowledgeModeTier } from "../domain/ai-estimator-knowledge-mode-tiers.js";
import { selectedInHouseBaseRate, selectedInHouseComponents } from "../domain/ai-estimator-knowledge-in-house-components.js";
import { calculateEstimateSellingAmountPaise, ESTIMATE_PRICING_MODES, currentEstimateLineRateMatches, estimateConfigurationRateMatches, type EstimatePricingMode } from "../domain/estimate-mode-pricing.js";
import { effectiveCommercialStatus, isCollaborativeEstimate, clientQuotationEditable } from "../domain/estimation-lifecycle.js";
import { ApiError } from "../middleware/errors.js";
import { EstimateModel } from "../models/Estimate.js";
import { LeadModel } from "../models/Lead.js";
import { ProjectModel } from "../models/Project.js";
import { UserModel } from "../models/User.js";
import { AuthorizationCoordinationModel } from "../models/AuthorizationCoordination.js";
import { AiEstimatorKnowledgeBasketModel } from "../models/AiEstimatorKnowledgeBasket.js";
import { AiEstimatorKnowledgeSubBasketModel } from "../models/AiEstimatorKnowledgeSubBasket.js";
import { AiEstimatorKnowledgeMainLineModel } from "../models/AiEstimatorKnowledgeMainLine.js";
import { AiEstimatorKnowledgeUomModel } from "../models/AiEstimatorKnowledgeUom.js";
import { assertEstimateEditable, estimatePhysicalScopeChanged, fenceCollaborativeEstimate } from "./estimate-collaboration-policy.service.js";
import { estimatorCatalogueTierPricing, fenceEstimateInHouseComponentReferences, resolveEstimatorCatalogueLines } from "./estimator-catalogue.service.js";
import type { AuditService } from "./audit.service.js";
import type { PublicUser } from "./auth.service.js";

type Row = Record<string, any>;
type Resolved = Awaited<ReturnType<typeof resolveEstimatorCatalogueLines>>;
type Source = NonNullable<ReturnType<Resolved["get"]>>;
const stableId = z.string().trim().min(1).max(500);
const version = z.number().int().positive().safe();
export const estimateTierSelectionSchema = z.object({
  expectedVersion: version,
  modeTier: z.enum(KNOWLEDGE_MODE_TIERS),
  revisionId: stableId,
  itemVersion: version,
  revisionVersion: version,
  uomId: stableId,
  selectedInHouseComponentIds: z.array(stableId).max(50).refine(ids => new Set(ids).size === ids.length).optional()
}).strict();
export type EstimateTierSelection = z.infer<typeof estimateTierSelectionSchema>;
export const estimateTierBatchSelectionSchema = z.object({ expectedVersion: version,
  lines: z.array(estimateTierSelectionSchema.omit({ expectedVersion: true }).extend({ lineItemId: stableId })).min(1).max(1000)
    .refine(lines => new Set(lines.map(line => line.lineItemId)).size === lines.length, "Change each line once.")
}).strict();
export type EstimateTierBatchSelection = z.infer<typeof estimateTierBatchSelectionSchema>;
export const estimateDimensionsUpdateSchema = z.object({
  expectedVersion: version, revisionId: stableId, itemVersion: version, revisionVersion: version, uomId: stableId,
  expectedDimensionRule: z.object({ formula: z.literal("length_width"), inputUnit: z.enum(ESTIMATE_DIMENSION_INPUT_UNITS),
    quantityUnit: z.enum(ESTIMATE_DIMENSION_QUANTITY_UNITS), uomId: stableId, decimalScale: z.number().int().min(0).max(3) }).strict()
    .refine(value => readEstimateDimensionRule(value) !== null, "Review the dimension units."),
  dimensions: z.object({ length: z.string().max(32), width: z.string().max(32), height: z.string().max(32) }).strict()
    .refine(value => canonicalEstimateDimensions(value) !== null, "Enter positive Length, Width and Height with up to six decimal places.")
}).strict();
export type EstimateDimensionsUpdate = z.infer<typeof estimateDimensionsUpdateSchema>;
type LineChange = { kind: "tier"; input: EstimateTierSelection } | { kind: "dimensions"; input: EstimateDimensionsUpdate };
const dimensionsNeedReview = (line: Row, source: Source) => source.line.dimensionsMandatory === true &&
  (!source.line.dimensionRule || !estimateDimensionRulesEqual(source.line.dimensionRule, line.dimensionRule) ||
    !estimateLineDimensionsValid({ ...line, dimensionsMandatory: true }));

const notFound = (): never => { throw new ApiError(404, "ESTIMATE_TIERS_NOT_FOUND", "Estimate tier choices are unavailable."); };
const changed = (): never => { throw new ApiError(409, "ESTIMATE_VERSION_CONFLICT", "The estimate changed. Refresh before applying this tier."); };
const unavailable = (): never => { throw new ApiError(409, "ESTIMATE_TIER_UNAVAILABLE", "This tier or its configured price is unavailable. Refresh the available choices."); };
const tierOf = (line: Row): KnowledgeModeTier => line.modeTier ?? "signature";
const modeOf = (line: Row): EstimatePricingMode | null => ESTIMATE_PRICING_MODES.includes(line.pricingMode) ? line.pricingMode : null;
const validMoney = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value) && value >= 0;

export async function estimateTierScope(actor: PublicUser, projectId: string, session?: ClientSession) {
  const userQuery = UserModel.findOne({ _id: actor.id, active: true, deletedAt: null, role: actor.role });
  const projectQuery = ProjectModel.findById(projectId);
  const estimateQuery = EstimateModel.findOne({ projectId }).select("+designerDraftContext");
  if (session) {
    userQuery.session(session);
    projectQuery.session(session);
    // Full-array writes must retain staff-only evidence for other, untouched lines.
    estimateQuery.select("+lineItems.pmcMarginSnapshot").session(session);
  }
  const user = await userQuery.lean();
  const project = await projectQuery.lean() as Row | null;
  const estimate = await estimateQuery.lean() as Row | null;
  if (!user || !project) return notFound();
  if (project.estimationWorkflowVersion === 3 && estimate && estimate.estimation?.workflowVersion !== 3) return notFound();
  const client = actor.role === "client" && project.clientId === actor.id;
  const sales = actor.role === "estimator_sales" && project.assignedEstimatorId === actor.id && (!estimate || estimate.ownerId === actor.id);
  const designer = actor.role === "designer" && estimate?.estimation?.phase === "post" && estimate.designPlanDesignerId === actor.id && (project.estimationWorkflowVersion !== 3 || project.primaryDesignerId === actor.id);
  const secondary = actor.role === "designer" && project.estimationWorkflowVersion === 3 && estimate?.estimation?.preApproval &&
    project.secondaryDesignerIds?.includes(actor.id) === true;
  if (!(client || sales || designer || secondary || actor.role === "super_admin")) return notFound();
  if (estimate) {
    const query = LeadModel.findOne({ _id: estimate.leadId, projectId });
    if (session) query.session(session);
    if (!await query.select({ _id: 1 }).lean()) return notFound();
  }
  const recoveringDraft = estimate != null && hasUnreleasedDesignerDraft(estimate);
  if (estimate && recoveringDraft && session) throw designerDraftRecoveryRequired();
  const sharedEstimate = estimate && recoveringDraft ? await readSharedEstimateWithoutDesignerDraft(estimate) : estimate;
  return { project, estimate: sharedEstimate, actor, client, secondary: Boolean(secondary),
    canUpdate: !recoveringDraft && (client || sales && !(estimate?.estimation?.workflowVersion === 3 && estimate.estimation.preApproval) || designer) };
}

function editing(context: Awaited<ReturnType<typeof estimateTierScope>>) {
  if (!context.estimate) return { editingAllowed: false, editingBlockReason: "not_started" as const };
  try {
    if (!(context.client && context.estimate.estimation?.workflowVersion === 3 && clientQuotationEditable(context.estimate))) assertEstimateEditable(context.estimate);
    if (!context.canUpdate) return { editingAllowed: false, editingBlockReason: "closed" as const };
    return { editingAllowed: true, editingBlockReason: null };
  } catch {
    const status = effectiveCommercialStatus(context.estimate);
    return { editingAllowed: false, editingBlockReason: ["sent_to_client", "ready_for_client", "pending_manager_assignment", "pending_designer_approval"].includes(status)
      ? "review_pending" as const : "closed" as const };
  }
}

export function estimateAmountFor(ratePaise: number, quantity: unknown, decimalScale: number): number | null {
  if (!validMoney(ratePaise) || typeof quantity !== "number" || !Number.isFinite(quantity) || quantity <= 0 ||
    !Number.isSafeInteger(decimalScale) || decimalScale < 0 || decimalScale > 6) return null;
  const match = /^(0|[1-9]\d*)(?:\.(\d+))?$/u.exec(String(quantity));
  if (!match || (match[2]?.length ?? 0) > decimalScale) return null;
  const divisor = 10n ** BigInt(decimalScale);
  const units = BigInt(match[1]!) * divisor + BigInt((match[2] ?? "").padEnd(decimalScale, "0") || "0");
  if (units > BigInt(Number.MAX_SAFE_INTEGER)) return null;
  const value = (BigInt(ratePaise) * units + divisor / 2n) / divisor;
  return value <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(value) : null;
}

export async function estimateTierChoices(line: Row, source?: Source, session?: ClientSession) {
  const mode = modeOf(line);
  const choices = [];
  for (const modeTier of KNOWLEDGE_MODE_TIERS) {
    if (isCustomCostLine(line)) {
      const pricing = source ? estimatorCatalogueTierPricing(source.line, modeTier) : null;
      let approved = false;
      if (source && line._customCostEstimateId && modeTier === tierOf(line)) {
        try {
          const estimateId = line._customCostEstimateId;
          approved = Boolean(revisionCustomApprovalId(line)
            ? await approvedRevisionCustomSelling(estimateId, line, source, session)
            : await approvedCustomCostSelling(estimateId, line, await customCostPricingContext(estimateId, line, source, session), session));
        } catch (error) { if (!(error instanceof ApiError)) throw error; }
      }
      choices.push({ modeTier, available: !!pricing && !!mode, unavailableReason: approved ? null : "Designer costing and approval are required for this Custom selection.",
        description: source?.line.tierDescriptions?.[modeTier] ?? null, ratePaise: approved ? line.ratePaise ?? null : null,
        amountPaise: approved ? line.amountPaise : null, inHouseComponents: undefined, source: source ? { revisionId: source.line.revisionId,
          itemVersion: source.line.itemVersion, revisionVersion: source.line.revisionVersion, uomId: source.line.uom.id } : null });
      continue;
    }
    const pricing = source ? estimatorCatalogueTierPricing(source.line, modeTier) : null;
    const matchingUom = source?.line.uom.id === line.uomId;
    const components = mode === "in_house" ? pricing?.inHouseComponents : undefined;
    let componentConfiguration: Awaited<ReturnType<typeof readCurrentEstimateComponentConfiguration>> | null = null;
    if (components !== undefined && source && matchingUom) {
      try { componentConfiguration = await readCurrentEstimateComponentConfiguration(source, modeTier, session); } catch { /* Show unavailable choices without borrowing another tier. */ }
    }
    const componentAmount = (selected: unknown) => {
      if (!source || !componentConfiguration) return null;
      try { return calculateEstimateComponentPricing(source, modeTier, line.quantity, selected, componentConfiguration); } catch { return null; }
    };
    const governed = mode === "in_house" && pricing?.inHousePolicy !== undefined;
    const componentChoices = governed ? undefined : components?.map(component => ({ id: component.id,
      label: [component.basketName, component.subBasketName].filter(Boolean).join(" / "),
      ratePaise: !component.unavailableReason && validMoney(component.baseRatePaise) ? component.baseRatePaise : null,
      available: !component.unavailableReason && componentAmount([component.id]) !== null,
      amountPaise: componentAmount([component.id])?.totalPaise ?? null }));
    const pmc = mode === "pmc" && pricing?.pmcPricing && source && matchingUom
      ? calculateEstimatePmcPayable(pricing.pmcPricing, line.quantity, source.line.uom.decimalScale) : null;
    const ratePaise = mode === "pmc" ? pmc?.lisnoUnitRatePaise ?? null : components !== undefined
      ? tierOf(line) === modeTier ? selectedInHouseBaseRate(components, line.selectedInHouseComponentIds) : null
      : mode && pricing ? pricing.modeBaseRatesPaise[mode] : null;
    const componentPricing = components !== undefined && (governed || tierOf(line) === modeTier)
      ? componentAmount(governed ? undefined : line.selectedInHouseComponentIds) : null;
    const hasCost = governed ? componentPricing !== null : components !== undefined ? componentChoices!.some(component => component.available) : validMoney(ratePaise);
    const available = Boolean(pricing && mode && matchingUom && hasCost);
    const unavailableReason = !source ? "Configuration is unavailable." : !matchingUom ? "Ask Sales to review the changed unit and quantity." :
      !pricing ? "This tier is not configured for this main line." : !mode ? "Ask Sales to choose a pricing mode." :
      !hasCost ? "Price is not configured for this tier." : null;
    // Zero is inside the inclusive low-quantity band and yields its unit rate even for an empty band.
    const lowBand = pmc && pricing?.pmcPricing && source
      ? calculateEstimatePmcPayable(pricing.pmcPricing, 0, source.line.uom.decimalScale) : null;
    const profitScopes = mode && mode !== "pmc" ? pricing?.profitPricing?.[mode] : undefined;
    choices.push({ modeTier, available, unavailableReason,
      ...(available && lowBand && pricing?.pmcPricing ? { vendorRateSchedule: {
        lowQuantityLimit: pricing.pmcPricing.lowQuantityLimit, marginBps: pricing.pmcPricing.pmcMarginBps,
        standardRatePaise: pricing.pmcPricing.baseRatePaise, lowQuantityRatePaise: lowBand.revisedUnitRatePaise
      } } : {}),
      description: source?.line.applicableTiers.includes(modeTier) ? source.line.tierDescriptions?.[modeTier] ?? null : null,
      ...(componentPricing ? { pricingBasis: ESTIMATE_COMPONENT_PRICING_BASIS, ...(governed ? { aggregatePricing: toEstimateAggregatePricing(componentPricing) } : { componentPricing }) } : {}),
      ...(governed ? { inHouseUsage: pricing.inHouseUsage, inHousePricingState: pricing.inHousePricingState } : {}),
      ratePaise: components === undefined && available && validMoney(ratePaise) ? ratePaise : null,
      amountPaise: mode === "pmc" ? pmc?.lisnoFeePaise ?? null : components !== undefined ? componentPricing?.totalPaise ?? null : available && validMoney(ratePaise) ? (profitScopes ? calculateEstimateSellingAmountPaise(profitScopes, line.quantity, source!.line.uom.decimalScale) : estimateAmountFor(ratePaise, line.quantity, source!.line.uom.decimalScale)) : null,
      source: source ? { revisionId: source.line.revisionId, itemVersion: source.line.itemVersion,
        revisionVersion: source.line.revisionVersion, uomId: source.line.uom.id } : null,
      ...(componentChoices === undefined ? {} : { inHouseComponents: componentChoices }) });
  }
  return choices;
}

/** Allocate across the complete saved scope before filtering rows by client visibility. */
function savedPayables(estimate: Row | null | undefined) {
  const rows = (estimate?.lineItems ?? []).filter((line: Row) => line.included !== false);
  const amounts: number[] = rows.map((line: Row) => line.amountPaise ?? (
    typeof line.amount === "number" ? Math.round(line.amount * 100) : null));
  if (!estimate || !amounts.every(validMoney)) return null;
  const subtotal = estimate.subtotalPaise ?? Math.round(estimate.subtotal * 100);
  const gst = estimate.gstPaise ?? Math.round(estimate.gst * 100);
  if (!validMoney(subtotal) || !validMoney(gst) || !Number.isSafeInteger(subtotal + gst) ||
      amounts.reduce((sum, amount) => sum + BigInt(amount), 0n) !== BigInt(subtotal) || subtotal === 0 && gst !== 0) return null;
  const tax = { subtotalPaise: subtotal, gstPaise: gst };
  const allocated = allocateEstimatePayables(amounts, tax);
  const amountsById = new Map<string, number>(rows.map((line: Row, index: number) => [String(line.id), allocated[index]!]));
  return { amountsById, tax };
}

export async function presentEstimateTiers(context: Awaited<ReturnType<typeof estimateTierScope>>, session?: ClientSession,
  options: { includeExcluded?: boolean } = {}) {
  const estimate = context.estimate;
  const projectId = String(context.project._id);
  const projectNumber = (await readProjectNumbers([projectId], session)).get(projectId) ?? null;
  const savedLines: Row[] = (estimate?.lineItems ?? []).filter((line: Row) => line.source === "configuration" && line.included);
  const presentedLines: Row[] = options.includeExcluded
    ? (estimate?.lineItems ?? []).filter((line: Row) => line.source === "configuration") : savedLines;
  const current = await resolveEstimatorCatalogueLines(presentedLines.map(line => String(line.mainLineId)), session);
  // Validate the full saved scope, including hidden work. Even a visible PMC split
  // can contain the whole estimate's tax basis, revealing a pending amount.
  const pending = context.client && estimate ? await unapprovedEstimatePriceIds(estimate, current, session) : new Set<string>();
  const needsApproval = (line: Row) => context.client &&
    (line.itemType === "temporary" || current.get(line.mainLineId)?.line.itemType === "temporary");
  const unapproved = (line: Row) => needsApproval(line) &&
    (!line.included || line.itemType !== "temporary" || pending.has(line.id));
  const withholdTotals = pending.size > 0 || savedLines.some(unapproved);
  const payables = savedPayables(estimate);
  // An unresolved current source cannot establish client visibility. Keep its cost in the total,
  // but let staff repair it without exposing a formerly visible line to the client.
  const lines = [];
  const staleCustom = new Set<string>();
  const staleComponents = new Set<string>();
  for (const savedLine of presentedLines.filter(line => !(context.client || context.secondary) || current.has(line.mainLineId) &&
    line.clientVisible !== false && current.get(line.mainLineId)!.line.clientVisible !== false)) {
      const source = current.get(savedLine.mainLineId);
      let line = savedLine;
      if (source && estimate && isCustomCostLine(line) && editing(context).editingAllowed) {
        line = await normalizeCustomCostLine(String(estimate._id), line, line, source, session);
        if (!line.customCostApproval) staleCustom.add(String(line.id));
      }
      if (editing(context).editingAllowed && line.pricingBasis === ESTIMATE_COMPONENT_PRICING_BASIS &&
        !isCustomCostLine(line) && (!source || !await currentEstimateComponentPricingMatches(line, source, session))) {
        staleComponents.add(String(line.id));
      }
      const restricted = needsApproval(savedLine);
      const hidePrice = unapproved(savedLine);
      lines.push({ id: String(line.id), mainLineId: String(line.mainLineId), mainLineName: source?.line.name ?? line.mainLineName,
        roomId: line.roomId, mainBasketId: line.mainBasketId, mainBasketName: source?.mainBasketName ?? line.mainBasketName,
        subBasketId: line.subBasketId ?? null, subBasketName: source?.subBasketName ?? line.subBasketName ?? null,
        roomName: line.roomName, quantity: line.quantity, uomName: line.uomName ?? line.unit,
        dimensionsMandatory: source?.line.dimensionsMandatory === true,
        dimensionRule: source?.line.dimensionsMandatory ? source.line.dimensionRule ?? null : readEstimateDimensionRule(line.dimensionRule),
        ...(canonicalEstimateDimensions(line.dimensions) ? { dimensions: canonicalEstimateDimensions(line.dimensions)! } : {}),
        dimensionsNeedReview: source ? dimensionsNeedReview(line, source) : true,
        customizationType: line.customizationType, rateSource: line.rateSource, customCostApproval: line.customCostApproval,
        ...(restricted && { priceReview: hidePrice ? "pending" as const : "approved" as const }),
        pricingMode: modeOf(line), modeTier: tierOf(line), ratePaise: !hidePrice && validMoney(line.ratePaise) ? line.ratePaise : null,
        amountPaise: !hidePrice && validMoney(line.amountPaise) ? line.amountPaise : null,
        ...(!hidePrice && !withholdTotals && readEstimatePmcPaymentSplit(line.pmcPaymentSplit) ? { pmcPaymentSplit: readEstimatePmcPaymentSplit(line.pmcPaymentSplit)! } : {}),
        ...(!hidePrice && estimateComponentLineAmountIsValid(line) ? { pricingBasis: ESTIMATE_COMPONENT_PRICING_BASIS, componentPricing: line.componentPricing } : {}),
        ...(!restricted && line.selectedInHouseComponentIds !== undefined && { selectedInHouseComponentIds: line.selectedInHouseComponentIds }),
        ...(!hidePrice && payables?.amountsById.has(String(line.id)) ? { taxInclusiveAmountPaise: payables.amountsById.get(String(line.id))! } : {}),
        ...(!hidePrice && payables && line.included && validMoney(line.ratePaise) ? { taxInclusiveRatePaise: recordedEstimateGrossRate(line.ratePaise, payables.tax) } : {}),
        choices: restricted ? [] : await estimateTierChoices({ ...line, _customCostEstimateId: estimate?._id }, source, session) });
    }
  const totalPaise = estimate?.totalPaise ?? (typeof estimate?.total === "number" ? Math.round(estimate.total * 100) : null);
  const editState = editing(context);
  return projectEstimateInHouseResponse({ projectId, projectNumber, estimateId: estimate ? String(estimate._id) : null,
    estimateVersion: estimate?.version ?? null, ...editState, totalPaise: !withholdTotals && validMoney(totalPaise) ? totalPaise : null,
    ...(!withholdTotals && payables?.tax),
    ...(withholdTotals && { priceReviewPending: true }),
    ...(estimate && editState.editingAllowed ? { provisionalValidUntil: proposalValidityDate(new Date(), PROPOSAL_VALIDITY_DAYS) } : {}),
    ...(withholdTotals || estimate?.roundOffPaise === undefined ? {} : { roundOffPaise: Number(estimate.roundOffPaise) }),
    ...(!withholdTotals && readEstimatePmcPaymentSummary(estimate?.pmcPaymentSummary) ? { pmcPaymentSummary: readEstimatePmcPaymentSummary(estimate?.pmcPaymentSummary)! } : {}),
    isIncomplete: withholdTotals || staleCustom.size > 0 || staleComponents.size > 0 || Boolean(estimate?.isIncomplete) || !!estimate && !estimatePmcPaymentsAreValid(estimate as any, { requirePmcSplit: true }) || savedLines.some(line => {
      const source = current.get(line.mainLineId);
      if (editState.editingAllowed && (line.pricingMode === "pmc" || line.rateSource === "configuration") &&
        line.pricingBasis !== ESTIMATE_COMPONENT_PRICING_BASIS && !isCustomCostLine(line)) {
        const pricing = source && estimatorCatalogueTierPricing(source.line, tierOf(line));
        if (!source || !pricing || !currentEstimateLineRateMatches(line, pricing, source.line.uom.decimalScale)) return true;
      }
      return source ? dimensionsNeedReview(line, source) : false;
    }), lines }, current);
}

export async function fenceEstimateTierSource(line: Row, session: ClientSession) {
  const dependencies = [
    [AiEstimatorKnowledgeBasketModel, { _id: line.mainBasketId, status: { $in: ["active", "inactive"] } }],
    ...(line.subBasketId ? [[AiEstimatorKnowledgeSubBasketModel, { _id: line.subBasketId, basketId: line.mainBasketId }]] : []),
    [AiEstimatorKnowledgeUomModel, { _id: line.uomId, status: { $in: ["active", "inactive"] } }],
    [AiEstimatorKnowledgeMainLineModel, { _id: line.mainLineId, basketId: line.mainBasketId, status: { $in: ["active", "draft", "inactive"] } }]
  ] as const;
  for (const [model, filter] of dependencies) {
    const result = await (model as typeof AiEstimatorKnowledgeMainLineModel).updateOne(filter,
      { $inc: { dependencyEpoch: 1 } }, { session, timestamps: false });
    if (result.matchedCount !== 1) unavailable();
  }
}

/** Narrow client commands derive commercial values on the server under the same estimate locks. */
export function createEstimateTiersService({ audit }: { audit: AuditService }) {
  async function changeLines(actor: PublicUser, projectId: string, changes: Array<{ lineItemId: string; change: LineChange }>) {
    const input = changes[0]!.change.input;
    const session = await mongoose.startSession();
    try {
      let result!: Awaited<ReturnType<typeof presentEstimateTiers>>;
      await session.withTransaction(async () => {
        await AuthorizationCoordinationModel.updateOne({ _id: "authorization" },
          { $inc: { revision: 1 }, $set: { updatedAt: new Date() } }, { upsert: true, session });
        const context = await estimateTierScope(actor, projectId, session);
        const estimate = context.estimate;
        if (!estimate || !context.canUpdate) return notFound();
        assertEstimateEditable(estimate);
        if (estimate.version !== input.expectedVersion) changed();
        const locked = await ProjectModel.updateOne({ _id: projectId,
          ...(context.client ? { clientId: actor.id } : {}) }, { $inc: { estimationFenceEpoch: 1 } }, { session });
        if (locked.matchedCount !== 1) return notFound();
        await fenceCollaborativeEstimate(estimate, session);
        let lineItems: Row[] = [...estimate.lineItems];
        const auditEvents: Parameters<AuditService["appendInMongoTransaction"]>[0][] = [];
        for (const { lineItemId, change } of changes) {
        const input = change.input;
        const line: Row | undefined = lineItems.find((entry: Row) => entry.id === lineItemId && entry.source === "configuration" && entry.included);
        if (!line || context.client && line.clientVisible === false) return notFound();
        await fenceEstimateTierSource(line, session);
        const current = await resolveEstimatorCatalogueLines([String(line.mainLineId)], session);
        const source = current.get(line.mainLineId);
        if (context.client && source?.line.clientVisible === false) return notFound();
        if (!source) return unavailable();
        if (context.client && change.kind === "tier" &&
          (line.itemType === "temporary" || source.line.itemType === "temporary")) return unavailable();
        if (source.line.revisionId !== input.revisionId || source.line.itemVersion !== input.itemVersion ||
          source.line.revisionVersion !== input.revisionVersion || source.line.uom.id !== input.uomId || line.uomId !== input.uomId ||
          source.line.basketId !== line.mainBasketId || source.line.subBasketId !== line.subBasketId) {
          throw new ApiError(409, "ESTIMATE_CONFIGURATION_CHANGED", "Configuration changed. Refresh and review this line before saving.");
        }
        const mode = modeOf(line);
        const selectedTier = change.kind === "tier" ? change.input.modeTier : tierOf(line);
        const pricing = estimatorCatalogueTierPricing(source.line, selectedTier);
        let selected: string[] | undefined = line.selectedInHouseComponentIds;
        let quantity = line.quantity;
        let dimensions = line.dimensions;
        let ratePaise: number | null;
        let rateSource = line.rateSource;
        if (isCustomCostLine(line)) {
          if (!pricing || !mode) return unavailable();
          if (change.kind === "dimensions") {
            if (!source.line.dimensionRule || !estimateDimensionRulesEqual(change.input.expectedDimensionRule, source.line.dimensionRule)) return unavailable();
            const calculated = calculateDimensionQuantity(source.line.dimensionRule, change.input.dimensions);
            if (!calculated) return unavailable();
            dimensions = calculated.dimensions; quantity = calculated.quantity;
          } else if (mode === "in_house") selected = resolveEstimateInHouseSelection(source, selectedTier, change.input.selectedInHouseComponentIds) as string[];
          const nextLine = await normalizeCustomCostLine(String(estimate._id), { ...line, ...customCostCurrentFields(source),
            modeTier: selectedTier, quantity, dimensions, selectedInHouseComponentIds: selected }, line, source, session);
          lineItems = lineItems.map((entry: Row) => entry.id === lineItemId ? nextLine : entry);
          auditEvents.push({ actorId: actor.id, action: change.kind === "tier" ? "estimate_tier_selected" : "estimate_dimensions_updated",
            entityType: "estimate", entityId: String(estimate._id), occurredAt: new Date().toISOString(),
            newValues: { lineItemId, modeTier: selectedTier, customCostApprovalRequired: !nextLine.customCostApproval } });
          continue;
        }
        const pmcFor = (units: number) => mode === "pmc" && pricing?.pmcPricing
          ? calculateEstimatePmcPayable(pricing.pmcPricing, units, source.line.uom.decimalScale) : null;
        if (change.kind === "tier") {
          if (dimensionsNeedReview(line, source)) {
            throw new ApiError(409, "ESTIMATE_DIMENSIONS_REQUIRED", "Enter or review Length, Width and Height before changing this line’s tier.");
          }
          if (!pricing || !mode || source.line.basePriceAvailability[selectedTier][mode] !== true) return unavailable();
          if (mode === "in_house" && pricing.inHouseComponents !== undefined) {
            selected = resolveEstimateInHouseSelection(source, selectedTier, change.input.selectedInHouseComponentIds) as string[] | undefined;
            const components = selectedInHouseComponents(pricing.inHouseComponents, selected);
            if (!components || components.some(component => component.unavailableReason)) return unavailable();
            ratePaise = selectedInHouseBaseRate(pricing.inHouseComponents, selected);
          } else {
            if (change.input.selectedInHouseComponentIds?.length) return unavailable();
            selected = undefined;
            ratePaise = mode === "pmc" ? pmcFor(quantity)?.lisnoUnitRatePaise ?? null : pricing.modeBaseRatesPaise[mode];
          }
          if (!validMoney(ratePaise)) return unavailable();
          rateSource = "configuration";
        } else {
          if (!pricing) return unavailable();
          if (!source.line.dimensionsMandatory || !source.line.dimensionRule) {
            throw new ApiError(409, "ESTIMATE_DIMENSIONS_UNAVAILABLE", "Dimensions require a supported area UOM configured for this main line.");
          }
          if (!estimateDimensionRulesEqual(change.input.expectedDimensionRule, source.line.dimensionRule)) {
            throw new ApiError(409, "ESTIMATE_DIMENSIONS_CHANGED", "The measurement units or precision changed. Refresh and review the dimensions before saving.");
          }
          const calculated = calculateDimensionQuantity(source.line.dimensionRule, change.input.dimensions);
          if (!calculated) throw new ApiError(400, "ESTIMATE_DIMENSIONS_INVALID", "Enter valid positive dimensions that produce a supported quantity.");
          dimensions = calculated.dimensions;
          quantity = calculated.quantity;
          ratePaise = validMoney(line.ratePaise) ? line.ratePaise : null;
          if (!estimateConfigurationRateMatches({ ...line, rateSource: "manual" }, pricing.modeBaseRatesPaise, pricing.inHouseComponents)) {
            throw new ApiError(409, "ESTIMATE_COMPONENT_SELECTION_INVALID", "Ask Sales to review this line’s pricing mode and In-house components before saving dimensions.");
          }
          // Measurement edits never silently replace a manual rate or a saved component choice.
          // Configured rates must still agree with the current chosen tier before changing money.
          if (rateSource === "configuration") {
            if (line.pricingBasis === ESTIMATE_COMPONENT_PRICING_BASIS && !await currentEstimateComponentPricingMatches(line, source, session)) {
              throw new ApiError(409, "ESTIMATE_DIMENSIONS_PRICE_CHANGED", "The configured component price changed. Ask Sales to review this line before saving dimensions.");
            }
            const configuredRate = mode === "pmc" ? pmcFor(line.quantity)?.lisnoUnitRatePaise : mode && pricing ? mode === "in_house" && pricing.inHouseComponents !== undefined
              ? selectedInHouseBaseRate(pricing.inHouseComponents, selected) : pricing.modeBaseRatesPaise[mode] : null;
            if (validMoney(ratePaise) && (!pricing || configuredRate !== ratePaise)) {
              throw new ApiError(409, "ESTIMATE_DIMENSIONS_PRICE_CHANGED", "The configured price changed. Ask Sales to review this line before saving dimensions.");
            }
          }
        }
        const componentPricing = mode === "in_house" && rateSource === "configuration" && pricing?.inHouseComponents !== undefined
          ? await resolveEstimateComponentPricing(source, selectedTier, quantity, selected, session) : undefined;
        if (componentPricing) ratePaise = null;
        const pmc = pmcFor(quantity);
        if (mode === "pmc") {
          if (!pmc) return unavailable();
          ratePaise = pmc.lisnoUnitRatePaise;
          rateSource = "configuration";
        }
        const profitScopes = rateSource === "configuration" && mode && mode !== "pmc" ? pricing?.profitPricing?.[mode] : undefined;
        const amountPaise = pmc ? pmc.lisnoFeePaise : componentPricing ? componentPricing.totalPaise : ratePaise === null ? null
          : profitScopes
            ? calculateEstimateSellingAmountPaise(profitScopes, quantity, source.line.uom.decimalScale)
            : estimateAmountFor(ratePaise, quantity, source.line.uom.decimalScale);
        if (ratePaise !== null && amountPaise === null) return unavailable();
        const nextLine: Row = { ...line, modeTier: selectedTier, rateSource, ratePaise, rate: ratePaise === null ? null : ratePaise / 100,
          quantity, amountPaise, amount: amountPaise === null ? null : amountPaise / 100, revisionId: source.line.revisionId,
          sourceItemStatus: source.line.itemStatus, sourceRevisionStatus: source.line.revisionStatus,
          sourceItemVersion: source.line.itemVersion, sourceRevisionVersion: source.line.revisionVersion,
          mainBasketName: source.mainBasketName, subBasketName: source.subBasketName, mainLineName: source.line.name,
          itemType: source.line.itemType, clientVisible: source.line.clientVisible, uomCode: source.line.uom.code,
          uomDecimalScale: source.line.uom.decimalScale, uomName: source.line.uom.name, unit: source.line.uom.name,
          dimensionsMandatory: source.line.dimensionsMandatory === true,
          designRules: source.line.designRules, designRulesDigest: source.line.designRulesDigest, estimateNotes: source.line.estimateNotes };
        delete nextLine.pricingBasis;
        delete nextLine.componentPricing;
        delete nextLine.pmcPaymentSplit;
        delete nextLine.pmcMarginSnapshot;
        delete nextLine.pmcVendorPayable;
        if (pmc) {
          nextLine.pmcVendorPayable = true;
          nextLine.pmcMarginSnapshot = { vendorAmountPaise: pmc.finalVendorChargesPaise, pmcMarginBps: pmc.pmcMarginBps, pmcMarginAmountPaise: pmc.pmcMarginAmountPaise };
        }
        if (componentPricing) { nextLine.pricingBasis = ESTIMATE_COMPONENT_PRICING_BASIS; nextLine.componentPricing = componentPricing; }
        if (source.line.dimensionsMandatory) nextLine.dimensionRule = source.line.dimensionRule;
        if (dimensions !== undefined) nextLine.dimensions = dimensions;
        delete nextLine.selectedInHouseComponentIds;
        if (selected !== undefined) nextLine.selectedInHouseComponentIds = selected;
        lineItems = lineItems.map((entry: Row) => entry.id === lineItemId ? nextLine : entry);
        await fenceEstimateInHouseComponentReferences([nextLine], current, session);
        auditEvents.push({ actorId: actor.id,
          action: change.kind === "tier" ? "estimate_tier_selected" : "estimate_dimensions_updated", entityType: "estimate", entityId: String(estimate._id),
          occurredAt: new Date().toISOString(), oldValues: { lineItemId, modeTier: tierOf(line), estimateVersion: input.expectedVersion,
            ...(change.kind === "dimensions" ? { dimensions: line.dimensions ?? null, quantity: line.quantity, dimensionRule: line.dimensionRule ?? null } : {}) },
          newValues: { lineItemId, modeTier: selectedTier, estimateVersion: input.expectedVersion + 1, ratePaise, amountPaise,
            selectedInHouseComponentIds: selected ?? [], ...(change.kind === "dimensions" ? { dimensions, quantity, dimensionRule: nextLine.dimensionRule } : {}) } });
        }
        assertCurrentPmcDraftBasis(lineItems);
        let subtotalPaise = 0;
        for (const entry of lineItems) {
          if (!entry.included) continue;
          const amount = entry.amountPaise ?? (entry.source === "configuration" ? null : Math.round(Number(entry.amount) * 100));
          if (amount === null) continue;
          if (!validMoney(amount) || !Number.isSafeInteger(subtotalPaise + amount)) return unavailable();
          subtotalPaise += amount;
        }
        const gstPaise = Number((BigInt(subtotalPaise) * 18n + 50n) / 100n);
        const rounded = calculateEstimateTotal(subtotalPaise, gstPaise);
        if (!rounded) return unavailable();
        const { totalPaise, roundOffPaise } = rounded;
        let pmcPayments: ReturnType<typeof buildEstimatePmcPayments>;
        try { pmcPayments = lineItems.some(line => line.included && isCustomCostLine(line) && line.pricingMode === "pmc" && line.amountPaise === null)
          ? customCostEstimateTotals(lineItems) as ReturnType<typeof buildEstimatePmcPayments>
          : buildEstimatePmcPayments(lineItems, { subtotalPaise, gstPaise, totalPaise, roundOffPaise }); }
        catch { return unavailable(); }
        lineItems = pmcPayments.lineItems;
        if (actor.role === "designer") await assertNoDirectApprovedEstimateChanges(estimate, { lineItems }, session);
        const values: Row = { ...(pmcPayments.pmcPaymentSummary ? { pmcPaymentSummary: pmcPayments.pmcPaymentSummary } : {}), lineItems, subtotalPaise, gstPaise, totalPaise, roundOffPaise,
          subtotal: subtotalPaise / 100, gst: gstPaise / 100, total: totalPaise / 100,
          isIncomplete: lineItems.some((entry: Row) => entry.included && entry.source === "configuration" &&
            ((!validMoney(entry.ratePaise) || !validMoney(entry.amountPaise)) && !estimateComponentLineAmountIsValid(entry) || !estimateLineDimensionsValid(entry))), status: "draft" };
        if (isCollaborativeEstimate(estimate)) {
          values["estimation.status"] = "draft";
          values.status = estimate.estimation.preApproval ? "client_approved" : "draft";
          if (estimatePhysicalScopeChanged(estimate, { ...estimate, lineItems })) values["estimation.designScopeRevision"] = estimate.estimation.designScopeRevision + 1;
        }
        const saved = await EstimateModel.findOneAndUpdate({ _id: estimate._id, version: input.expectedVersion },
          { $set: values, ...(pmcPayments.pmcPaymentSummary ? {} : { $unset: { pmcPaymentSummary: "" } }), $inc: { version: 1 } }, { session, returnDocument: "after", runValidators: true }).lean() as Row | null;
        if (!saved) return changed();
        await reconcileEstimateItemReviews(saved, session, actor.id);
        for (const event of auditEvents) await audit.appendInMongoTransaction(event, session);
        result = await presentEstimateTiers({ ...context, estimate: saved }, session);
      });
      return result;
    } finally { await session.endSession(); }
  }
  return {
    async detail(actor: PublicUser, projectId: string) {
      const context = await estimateTierScope(actor, projectId);
      if (context.estimate?.estimation?.workflowVersion === 3) {
        const { createQuotationService } = await import("./quotation.service.js");
        return createQuotationService({ audit }).detail(actor, projectId);
      }
      return presentEstimateTiers(context);
    },
    async selectBatch(actor: PublicUser, projectId: string, command: EstimateTierBatchSelection) {
      const parsed = estimateTierBatchSelectionSchema.safeParse(command);
      if (!parsed.success) throw new ApiError(400, "VALIDATION_ERROR", "Choose valid tiers and current configuration.");
      const context = await estimateTierScope(actor, projectId);
      if (context.estimate?.estimation?.workflowVersion === 3) {
        throw new ApiError(400, "VALIDATION_ERROR", "Use quotation group operations for this estimate.");
      }
      return changeLines(actor, projectId, parsed.data.lines.map(({ lineItemId, ...line }) => ({ lineItemId,
        change: { kind: "tier", input: { ...line, expectedVersion: parsed.data.expectedVersion } } })));
    },
    async select(actor: PublicUser, projectId: string, lineItemId: string, command: EstimateTierSelection) {
      const parsed = estimateTierSelectionSchema.safeParse(command);
      if (!parsed.success) throw new ApiError(400, "VALIDATION_ERROR", "Choose a valid tier and current configuration.");
      const context = await estimateTierScope(actor, projectId);
      if (context.estimate?.estimation?.workflowVersion === 3) {
        const { createQuotationService } = await import("./quotation.service.js");
        const { expectedVersion, modeTier, selectedInHouseComponentIds, ...source } = parsed.data;
        return createQuotationService({ audit }).save(actor, projectId, { expectedVersion, operations: [{ kind: "update", lineItemId, source, modeTier, selectedInHouseComponentIds }] });
      }
      return changeLines(actor, projectId, [{ lineItemId, change: { kind: "tier", input: parsed.data } }]);
    },
    async updateDimensions(actor: PublicUser, projectId: string, lineItemId: string, command: EstimateDimensionsUpdate) {
      const parsed = estimateDimensionsUpdateSchema.safeParse(command);
      if (!parsed.success) throw new ApiError(400, "VALIDATION_ERROR", "Enter valid Length, Width and Height and current configuration.");
      const context = await estimateTierScope(actor, projectId);
      if (context.estimate?.estimation?.workflowVersion === 3) {
        const { createQuotationService } = await import("./quotation.service.js");
        const { expectedVersion, dimensions, expectedDimensionRule, ...source } = parsed.data;
        return createQuotationService({ audit }).save(actor, projectId, { expectedVersion, operations: [{ kind: "update", lineItemId, source, dimensions }] });
      }
      return changeLines(actor, projectId, [{ lineItemId, change: { kind: "dimensions", input: parsed.data } }]);
    }
  };
}
