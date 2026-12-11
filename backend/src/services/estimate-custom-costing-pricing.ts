import type { ClientSession } from "mongoose";
import type { CustomCostInputs, CustomCostingComponent } from "../contracts/estimate-custom-costing.js";
import { customCostDigest, customCostInputsComplete, isCustomCostLine, clearCustomCostSelling } from "../domain/estimate-custom-costing.js";
import { calculateEstimatePmcPayable } from "../domain/estimate-pmc-payable.js";
import { calculateEstimateSellingAmountPaise, calculateEstimateStandardSellingAmountPaise, readEstimateLowQuantityPolicy, ESTIMATE_LOW_QUANTITY_FORMULA } from "../domain/estimate-profit.js";
import { canonicalizeScaledDecimal } from "../domain/ai-estimator-knowledge-calculation.js";
import { projectKnowledgeModeTierSection, type KnowledgeModeTier } from "../domain/ai-estimator-knowledge-mode-tiers.js";
import { readInHouseComponents, selectedInHouseComponents, type KnowledgeInHouseComponent } from "../domain/ai-estimator-knowledge-in-house-components.js";
import { ESTIMATE_COMPONENT_PRICING_BASIS } from "../domain/estimate-component-pricing.js";
import { estimateDimensionSnapshotValid } from "../domain/estimate-dimension-snapshot.js";
import { calculateEstimateTotal } from "../domain/estimate-total-rounding.js";
import { buildEstimatePmcPayments } from "../domain/estimate-pmc-payment-split.js";
import { ApiError } from "../middleware/errors.js";
import { AiEstimatorKnowledgeSectionModel } from "../models/AiEstimatorKnowledgeSection.js";
import { AiEstimatorKnowledgeMainLineModel } from "../models/AiEstimatorKnowledgeMainLine.js";
import { EstimateCustomCostingModel } from "../models/EstimateCustomCosting.js";
import { EstimateCustomCostDecisionModel } from "../models/EstimateCustomCostDecision.js";
import { calculateEstimateComponentPricing, resolveEstimateInHouseSelection } from "./estimate-component-pricing.service.js";
import { estimatorCatalogueTierPricing, fenceEstimateInHouseComponentReferences, resolveEstimatorCatalogueLines, type EstimatorCatalogueLine } from "./estimator-catalogue.service.js";
import { approvedRevisionCustomSelling, revisionCustomApprovalId } from "./estimate-revision-custom-pricing.service.js";

// PMC arithmetic is unchanged; retain its existing approval fingerprint identity.
const PMC_LOW_QUANTITY_FORMULA = "selling_impact_v1";

type Row = Record<string, any>;
export type CustomCostSource = { line: EstimatorCatalogueLine; mainBasketName: string; subBasketName: string | null };
export interface CustomCostPricingContext {
  source: CustomCostSource;
  fingerprint: string;
  modeTier: KnowledgeModeTier;
  policy: Row;
  configuration?: KnowledgeInHouseComponent[];
  components: CustomCostingComponent[];
}

export function customCostCurrentFields(source: CustomCostSource): Row {
  return { revisionId: source.line.revisionId, sourceItemVersion: source.line.itemVersion, sourceRevisionVersion: source.line.revisionVersion,
    sourceItemStatus: source.line.itemStatus, sourceRevisionStatus: source.line.revisionStatus,
    mainBasketId: source.line.basketId, subBasketId: source.line.subBasketId,
    mainBasketName: source.mainBasketName, subBasketName: source.subBasketName, mainLineName: source.line.name,
    uomId: source.line.uom.id, uomName: source.line.uom.name, uomCode: source.line.uom.code, uomDecimalScale: source.line.uom.decimalScale,
    unit: source.line.uom.name, clientVisible: source.line.clientVisible, dimensionsMandatory: source.line.dimensionsMandatory,
    ...(source.line.dimensionRule ? { dimensionRule: source.line.dimensionRule } : {}),
    designRules: source.line.designRules, designRulesDigest: source.line.designRulesDigest, estimateNotes: source.line.estimateNotes };
}

const unavailable = (message = "Complete the current Configuration pricing rules before approving this Custom item.") =>
  new ApiError(409, "CUSTOM_COST_POLICY_UNAVAILABLE", message);
const withoutBase = (value: Row) => { const { baseRatePaise: _base, ...policy } = value; return policy; };

export async function customCostPricingContext(estimateId: string, line: Row, source: CustomCostSource,
  session?: ClientSession, fence = false): Promise<CustomCostPricingContext> {
  if (!isCustomCostLine(line) || !line.id || !line.roomId || !line.mainLineId || source.line.itemType !== "main_line" ||
      line.mainLineId !== source.line.mainLineId || line.uomId !== source.line.uom.id ||
      !Number.isFinite(line.quantity) || line.quantity <= 0 || !estimateDimensionSnapshotValid(line)) throw unavailable("Save valid scope, quantity and dimensions for this Custom item first.");
  const modeTier = (line.modeTier ?? "signature") as KnowledgeModeTier;
  const tier = estimatorCatalogueTierPricing(source.line, modeTier);
  if (!tier) throw unavailable();
  const raw = await AiEstimatorKnowledgeSectionModel.findOne({ mainLineId: source.line.mainLineId,
    revisionId: source.line.revisionId, sectionKey: "advanced" }).session(session ?? null).lean();
  if (!raw) throw unavailable();
  const section = projectKnowledgeModeTierSection(raw, modeTier);
  if (section.applicability !== "configured") throw unavailable();
  const payload = section.payload as Row;
  let policy: Row;
  let configuration: KnowledgeInHouseComponent[] | undefined;
  let components: CustomCostingComponent[] = [];
  if (line.pricingMode === "in_house") {
    const all = readInHouseComponents(payload);
    const selectedIds = resolveEstimateInHouseSelection(source, modeTier, line.selectedInHouseComponentIds);
    const selected = selectedInHouseComponents(all ?? null, selectedIds);
    if (!selected?.length || selected.some(row => !row.labor || !row.material)) throw unavailable("Complete and select the In-house labour and material components first.");
    configuration = selected;
    policy = { inHousePolicy: tier.inHousePolicy ?? null, components: selected.map(row => ({ id: row.id, basketId: row.basketId,
      subBasketId: row.subBasketId, labor: withoutBase(row.labor!), material: withoutBase(row.material!) })) };
    components = selected.map(row => ({ id: row.id,
      name: tier.inHouseComponents?.find(item => item.id === row.id)?.basketName ?? row.id,
      laborRequired: true, materialRequired: true }));
  } else if (line.pricingMode === "pmc" || line.pricingMode === "sub_vendor") {
    const settings = payload.modeCalculations?.[line.pricingMode];
    const marginKey = line.pricingMode === "pmc" ? "pmcMarginBps" : "subVendorMarginBps";
    if (!settings || typeof settings.lowQuantityLimit !== "string" || !Number.isSafeInteger(payload[marginKey])) throw unavailable();
    policy = { lowQuantityLimit: settings.lowQuantityLimit, impactBps: settings.impactBps ?? 1000, [marginKey]: payload[marginKey] };
  } else throw unavailable("Select a pricing mode for this Custom item.");
  const fingerprint = customCostDigest({ estimateId, lineId: line.id, roomId: line.roomId, mainLineId: line.mainLineId,
    specification: line.specification ?? null, dimensions: line.dimensions ?? null, dimensionRule: source.line.dimensionRule,
    dimensionsMandatory: source.line.dimensionsMandatory, quantity: canonicalizeScaledDecimal(String(line.quantity), source.line.uom.decimalScale),
    uomId: source.line.uom.id, quantityScale: source.line.uom.decimalScale, pricingMode: line.pricingMode, modeTier,
    classification: line.classification ?? "standard", designRules: source.line.designRules, estimateNotes: source.line.estimateNotes,
    configuredBaseProfit: true, lowQuantityFormula: line.pricingMode === "pmc" ? PMC_LOW_QUANTITY_FORMULA : ESTIMATE_LOW_QUANTITY_FORMULA, ...(line.pricingMode === "pmc" ? {} : { sellingPriceIncludesBase: true }), policy });
  if (session && fence) {
    const locked = await AiEstimatorKnowledgeMainLineModel.updateOne({ _id: source.line.mainLineId,
      version: source.line.itemVersion }, { $inc: { dependencyEpoch: 1 } }, { session, timestamps: false });
    if (!locked.matchedCount) throw unavailable("Configuration changed. Refresh this Custom item before continuing.");
    await fenceEstimateInHouseComponentReferences([line], new Map([[source.line.mainLineId, source]]), session);
  }
  return { source, fingerprint, modeTier, policy, configuration, components };
}

export function calculateCustomCostSelling(line: Row, context: CustomCostPricingContext, costs: CustomCostInputs): Row {
  if (!customCostInputsComplete(costs)) throw unavailable("Enter a positive base cost for every required input before approving.");
  try {
    if (line.pricingMode === "in_house") {
      if (costs.kind !== "components" || !context.configuration || costs.components.length !== context.configuration.length ||
        costs.components.some(item => !context.configuration!.some(row => row.id === item.componentId))) throw unavailable();
      const configuration = context.configuration.map(row => { const input = costs.components.find(item => item.componentId === row.id)!;
        return { ...row, labor: { ...row.labor!, baseRatePaise: input.laborCostPaise! }, material: { ...row.material!, baseRatePaise: input.materialCostPaise! } }; });
      const evidence = calculateEstimateComponentPricing(context.source, context.modeTier, line.quantity, line.selectedInHouseComponentIds, configuration);
      return { ratePaise: null, rate: null, amountPaise: evidence.totalPaise, amount: evidence.totalPaise / 100,
        pricingBasis: ESTIMATE_COMPONENT_PRICING_BASIS, componentPricing: evidence };
    }
    if (costs.kind !== "unit") throw unavailable();
    if (line.pricingMode === "pmc") {
      const result = calculateEstimatePmcPayable({ baseRatePaise: costs.baseCostPaise!, lowQuantityLimit: context.policy.lowQuantityLimit,
        impactBps: context.policy.impactBps, pmcMarginBps: context.policy.pmcMarginBps }, line.quantity, context.source.line.uom.decimalScale);
      if (!result) throw unavailable();
      return { ratePaise: result.lisnoUnitRatePaise, rate: result.lisnoUnitRatePaise / 100,
        amountPaise: result.lisnoFeePaise, amount: result.lisnoFeePaise / 100,
        pmcVendorPayable: true, pmcMarginSnapshot: { vendorUnitRatePaise: result.revisedUnitRatePaise, vendorAmountPaise: result.finalVendorChargesPaise,
          pmcMarginBps: result.pmcMarginBps, pmcMarginAmountPaise: result.pmcMarginAmountPaise } };
    }
    const lowQuantity = readEstimateLowQuantityPolicy(context.policy, context.source.line.uom.decimalScale);
    if (!lowQuantity) throw unavailable();
    const scopes = [{ baseRatePaise: costs.baseCostPaise!, profitBps: context.policy.subVendorMarginBps, lowQuantity }];
    const amountPaise = calculateEstimateSellingAmountPaise(scopes, line.quantity, context.source.line.uom.decimalScale);
    const ratePaise = calculateEstimateStandardSellingAmountPaise(scopes, 1, 0);
    if (amountPaise === null || ratePaise === null) throw unavailable();
    return { ratePaise, rate: ratePaise / 100, amountPaise, amount: amountPaise / 100 };
  } catch (error) { if (error instanceof ApiError) throw error; throw unavailable(); }
}

export async function approvedCustomCostSelling(estimateId: string, line: Row, context: CustomCostPricingContext,
  session?: ClientSession): Promise<Row | null> {
  if (revisionCustomApprovalId(line)) return approvedRevisionCustomSelling(estimateId, line, context.source, session);
  const reference = line.customCostApproval;
  if (!reference?.decisionId || reference.sourceFingerprint !== context.fingerprint) return null;
  const [decision, state] = await Promise.all([
    EstimateCustomCostDecisionModel.findOne({ _id: reference.decisionId, estimateId, lineId: line.id, roomId: line.roomId,
      mainLineId: line.mainLineId, action: "approved", sourceFingerprint: context.fingerprint }).session(session ?? null).lean(),
    EstimateCustomCostingModel.findById(estimateId).session(session ?? null).lean()
  ]);
  if (!decision || state?.lines?.find((item: Row) => item.lineId === line.id)?.decisionId !== reference.decisionId) return null;
  const selling = calculateCustomCostSelling(line, context, decision.costs as CustomCostInputs);
  if (selling.amountPaise !== decision.selling?.amountPaise || selling.ratePaise !== decision.selling?.ratePaise) return null;
  return { ...selling, rateSource: "designer_approved", customCostApproval: { decisionId: String(decision._id), sourceFingerprint: context.fingerprint } };
}

/** Called after an authorized scope save; browser price and approval fields are never authoritative. */
export async function normalizeCustomCostLine(estimateId: string | null, line: Row, prior: Row | undefined, source: CustomCostSource,
  session?: ClientSession): Promise<Row> {
  const next = clearCustomCostSelling(line);
  if (!estimateId || !prior?.customCostApproval || prior.id !== line.id) return next;
  try {
    const candidate = { ...line, customCostApproval: prior.customCostApproval };
    const selling = revisionCustomApprovalId(candidate)
      ? await approvedRevisionCustomSelling(estimateId, candidate, source, session)
      : await approvedCustomCostSelling(estimateId, candidate, await customCostPricingContext(estimateId, line, source, session), session);
    return selling ? { ...next, ...selling, amountPaise: line.included ? selling.amountPaise : 0, amount: line.included ? selling.amount : 0 } : next;
  } catch (error) { if (error instanceof ApiError) return next; throw error; }
}

export async function assertEstimateCustomCostingReady(estimate: Row, session?: ClientSession): Promise<void> {
  const lines: Row[] = (estimate.lineItems ?? []).filter((line: Row) => line.included && isCustomCostLine(line));
  if (!lines.length) return;
  const estimateId = String(estimate._id ?? estimate.id);
  if (session) await EstimateCustomCostingModel.updateOne({ _id: estimateId }, { $inc: { fenceEpoch: 1 } }, { session });
  const sources = await resolveEstimatorCatalogueLines(lines.map(line => line.mainLineId), session);
  for (const line of lines) {
    const source = sources.get(line.mainLineId);
    if (!source) throw unavailable();
    const approved = revisionCustomApprovalId(line)
      ? await approvedRevisionCustomSelling(estimateId, line, source, session)
      : await approvedCustomCostSelling(estimateId, line, await customCostPricingContext(estimateId, line, source, session, !!session), session);
    if (!approved || line.rateSource !== "designer_approved" || line.ratePaise !== approved.ratePaise || line.amountPaise !== approved.amountPaise ||
      line.pricingMode === "pmc" && (line.pmcPaymentSplit?.version !== 2 || line.pmcPaymentSplit?.vendorAmountPaise !== approved.pmcMarginSnapshot.vendorAmountPaise ||
        line.pmcPaymentSplit?.marginBps !== approved.pmcMarginSnapshot.pmcMarginBps || line.pmcPaymentSplit?.lisnoAmountPaise !== approved.pmcMarginSnapshot.pmcMarginAmountPaise))
      throw new ApiError(409, "CUSTOM_COST_APPROVAL_REQUIRED", "The Designer must approve the current cost of every included Custom item before sending this estimate.");
  }
}

/** Partial saves must not combine a historical vendor-based line with current fee-based totals. */
export function assertCurrentPmcDraftBasis(lines: readonly Row[]): void {
  if (lines.some(line => line.included && line.pricingMode === "pmc" && line.amountPaise != null &&
      line.pmcMarginSnapshot?.vendorAmountPaise == null)) {
    throw new ApiError(409, "ESTIMATE_CONFIGURATION_CHANGED",
      "This draft contains older PMC prices. Open the estimate in the estimation workspace and save the current Configuration prices before continuing.");
  }
}

/** Incomplete Custom PMC rows have no fabricated vendor split until they are approved. */
export function customCostEstimateTotals(lines: Row[]): Row {
  assertCurrentPmcDraftBasis(lines);
  const subtotalPaise = lines.reduce((sum, line) => { const amount = line.included ? line.amountPaise ?? 0 : 0;
    if (!Number.isSafeInteger(amount) || amount < 0 || !Number.isSafeInteger(sum + amount)) throw unavailable("The estimate amount exceeds the supported range.");
    return sum + amount; }, 0);
  const gstPaise = Number((BigInt(subtotalPaise) * 18n + 50n) / 100n);
  const rounded = calculateEstimateTotal(subtotalPaise, gstPaise);
  if (!rounded) throw unavailable("The estimate amount exceeds the supported range.");
  const hasPendingPmc = lines.some(line => line.included && line.pricingMode === "pmc" && line.amountPaise === null);
  const payments = hasPendingPmc ? { lineItems: lines.map(({ pmcPaymentSplit: _old, ...line }) => line), pmcPaymentSummary: undefined }
    : buildEstimatePmcPayments(lines, { subtotalPaise, gstPaise, ...rounded });
  return { ...payments, subtotalPaise, gstPaise, ...rounded, subtotal: subtotalPaise / 100, gst: gstPaise / 100, total: rounded.totalPaise / 100,
    isIncomplete: lines.some(line => line.included && line.amountPaise === null) };
}
