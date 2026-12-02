import mongoose, { type ClientSession } from "mongoose";

import type {
  KnowledgeAvailability,
  KnowledgeContext,
  KnowledgePreview,
  KnowledgeQualityControlOptionKind,
  KnowledgeQualityControlOptionReference
} from "../contracts/ai-estimator-knowledge.js";
import {
  calculateKnowledgePreview,
  KnowledgeCalculationError,
  parseScaledDecimal,
  type CalculateKnowledgePreviewInput
} from "../domain/ai-estimator-knowledge-calculation.js";
import { calculateKnowledgeInHousePrice, calculateKnowledgeModePrice, calculateKnowledgePmcPrice, calculateKnowledgeSubVendorPrice } from "../domain/ai-estimator-knowledge-mode-calculation.js";
import { buildKnowledgeConfigurationContext } from "../domain/ai-estimator-knowledge-configuration-context.js";
import { selectCurrentMainLineRevision } from "../domain/ai-estimator-knowledge-current-revision.js";
import { createKnowledgeRevisionDigest } from "../domain/ai-estimator-knowledge-completeness.js";
import {
  AI_ESTIMATOR_KNOWLEDGE_MAX_ARRAY_ITEMS,
  AI_ESTIMATOR_KNOWLEDGE_MODE_FIELD_TYPES,
  AI_ESTIMATOR_KNOWLEDGE_SECTION_KEYS,
  type KnowledgeDurationUnit,
  type KnowledgeExecutionSource,
  type KnowledgeModeKind,
  type KnowledgeSectionApplicability,
  type KnowledgeSectionKey,
  type KnowledgeTaxTreatment
} from "../domain/ai-estimator-knowledge.js";
import {
  findCanonicalKnowledgePriorityById,
  type CanonicalKnowledgePriority
} from "../domain/ai-estimator-knowledge-priority.js";
import { isKnowledgeQualityControlOptionReference } from "../domain/ai-estimator-knowledge-quality-control-option.js";
import { normalizeKnowledgeBudgetAlterationTarget } from "../domain/ai-estimator-knowledge-recommendation.js";
import { ApiError } from "../middleware/errors.js";
import { AiEstimatorKnowledgeBasketModel } from "../models/AiEstimatorKnowledgeBasket.js";
import { AiEstimatorKnowledgeMainLineModel } from "../models/AiEstimatorKnowledgeMainLine.js";
import { AiEstimatorKnowledgeModeModel } from "../models/AiEstimatorKnowledgeMode.js";
import { AiEstimatorKnowledgePriceVersionModel } from "../models/AiEstimatorKnowledgePriceVersion.js";
import { AiEstimatorKnowledgePriorityModel } from "../models/AiEstimatorKnowledgePriority.js";
import { AiEstimatorKnowledgeRevisionModel } from "../models/AiEstimatorKnowledgeRevision.js";
import { AiEstimatorKnowledgeSectionModel } from "../models/AiEstimatorKnowledgeSection.js";
import { AiEstimatorKnowledgeSurfaceModel } from "../models/AiEstimatorKnowledgeSurface.js";
import { AiEstimatorKnowledgeSubBasketModel } from "../models/AiEstimatorKnowledgeSubBasket.js";
import { AiEstimatorKnowledgeTaxVersionModel } from "../models/AiEstimatorKnowledgeTaxVersion.js";
import { AiEstimatorKnowledgeUomModel } from "../models/AiEstimatorKnowledgeUom.js";
import type { PublicUser } from "./auth.service.js";
import {
  aiEstimatorKnowledgeActorGuard,
  type AiEstimatorKnowledgeActorGuard
} from "./ai-estimator-knowledge-actor.js";
import {
  resolveKnowledgeQualityControlOptionReferenceNames,
  type AiEstimatorKnowledgeQualityControlOptionService
} from "./ai-estimator-knowledge-quality-control-option.service.js";
import type { Clock } from "./workflow.js";
import { systemClock } from "./workflow.js";
import { mandatoryQualityParameters, readBasketQualityRevision } from "./ai-estimator-knowledge-basket-quality.js";

type Row = Record<string, unknown>;

export interface AiEstimatorKnowledgeContextRequest {
  readonly mainBasketId: string;
  readonly mainLineId: string;
  readonly specificationId?: string;
  readonly quantity?: string;
  readonly uomId?: string;
  readonly surfaceId?: string;
  readonly modeId?: string;
  readonly modeKind?: KnowledgeModeKind;
  readonly executionSource?: KnowledgeExecutionSource;
  readonly selectedInHouseComponentIds?: string[];
}

export interface AiEstimatorKnowledgeContextService {
  preview(
    actor: PublicUser,
    input: CalculateKnowledgePreviewInput
  ): Promise<KnowledgePreview>;
  resolve(
    actor: PublicUser,
    input: AiEstimatorKnowledgeContextRequest
  ): Promise<KnowledgeContext>;
}

export interface AiEstimatorKnowledgeContextServiceDependencies {
  readonly actorGuard?: AiEstimatorKnowledgeActorGuard;
  readonly qualityControlOptionResolver?: Pick<
    AiEstimatorKnowledgeQualityControlOptionService,
    "resolveReferenceNames"
  >;
  readonly now?: Clock;
}

export function createAiEstimatorKnowledgeContextService(
  dependencies: AiEstimatorKnowledgeContextServiceDependencies = {}
): AiEstimatorKnowledgeContextService {
  const actorGuard = dependencies.actorGuard ?? aiEstimatorKnowledgeActorGuard;
  const qualityControlOptionResolver = dependencies.qualityControlOptionResolver ?? {
    resolveReferenceNames: resolveKnowledgeQualityControlOptionReferenceNames
  };
  const now = dependencies.now ?? systemClock;

  return {
    async preview(actor, input) {
      await actorGuard.requireReadActor(actor);
      try {
        return {
          ...calculateKnowledgePreview(input),
          ...(input.modeCalculation ? { modeCalculation: calculateKnowledgeModePrice({
            ...input.modeCalculation, quantity: input.quantity!, quantityScale: input.quantityScale,
            markupBasis: input.modeCalculationMarkupBasis, discountBps: input.modeCalculationDiscountBps
          }) } : {}),
          ...(input.inHouseCalculation ? { inHouseCalculation: calculateKnowledgeInHousePrice({
            ...input.inHouseCalculation, quantity: input.quantity!, quantityScale: input.quantityScale,
            markupBasis: input.modeCalculationMarkupBasis, discountBps: input.modeCalculationDiscountBps
          }) } : {}),
          ...(input.pmcCalculation ? { pmcCalculation: calculateKnowledgePmcPrice({
            ...input.pmcCalculation, quantity: input.quantity!, quantityScale: input.quantityScale,
            discountBps: input.modeCalculationDiscountBps
          }) } : {}),
          ...(input.subVendorCalculation ? { subVendorCalculation: calculateKnowledgeSubVendorPrice({
            ...input.subVendorCalculation, quantity: input.quantity!, quantityScale: input.quantityScale,
            discountBps: input.modeCalculationDiscountBps
          }) } : {})
        };
      } catch (error) {
        if (error instanceof KnowledgeCalculationError) {
          throw new ApiError(400, "VALIDATION_ERROR", error.message, {
            preview: error.code
          });
        }
        throw error;
      }
    },

    async resolve(actor, input) {
      const result = await mongoose.connection.transaction(
        async (session) => {
          await actorGuard.requireReadActor(actor, session);
          return resolveContext(input, now(), session, qualityControlOptionResolver);
        },
        {
          readConcern: { level: "snapshot" },
          readPreference: "primary"
        }
      );
      if (!result) {
        throw new ApiError(
          500,
          "KNOWLEDGE_CONTEXT_FAILED",
          "Knowledge context could not be resolved."
        );
      }
      return result;
    }
  };
}

async function resolveContext(
  input: AiEstimatorKnowledgeContextRequest,
  evaluatedAt: Date,
  session: ClientSession,
  qualityControlOptionResolver: Pick<
    AiEstimatorKnowledgeQualityControlOptionService,
    "resolveReferenceNames"
  >
): Promise<KnowledgeContext> {
  assertSingleModeSelector(input);
  const mainLine = asRow(
    await AiEstimatorKnowledgeMainLineModel.findOne({
      _id: input.mainLineId,
      basketId: input.mainBasketId,
      status: { $in: ["active", "draft", "inactive"] }
    })
      .session(session)
      .lean()
      .exec()
  );
  if (!mainLine) unresolvedCore();

  const currentRevision = selectCurrentMainLineRevision(mainLine);
  if (!currentRevision) unresolvedCore();
  const revisionId = currentRevision.id;
  const basketDocument = await AiEstimatorKnowledgeBasketModel.findOne({
    _id: input.mainBasketId,
    status: { $ne: "archived" }
  }).session(session).lean().exec();
  const revisionDocument = await AiEstimatorKnowledgeRevisionModel.findOne({
    _id: revisionId,
    mainLineId: input.mainLineId,
    status: currentRevision.status
  }).session(session).lean().exec();
  const sectionDocuments = await AiEstimatorKnowledgeSectionModel.find({
    mainLineId: input.mainLineId,
    revisionId
  }).sort({ sectionKey: 1, _id: 1 }).session(session).lean().exec();
  const basket = asRow(basketDocument);
  const revision = asRow(revisionDocument);
  if (!basket || !revision) unresolvedCore();
  const basketQuality = await readBasketQualityRevision(basket, session);

  const sections = new Map<KnowledgeSectionKey, Row>();
  for (const document of sectionDocuments) {
    const row = asRow(document);
    if (!row) continue;
    const key = row.sectionKey;
    if (
      typeof key === "string" &&
      AI_ESTIMATOR_KNOWLEDGE_SECTION_KEYS.includes(key as KnowledgeSectionKey)
    ) {
      sections.set(key as KnowledgeSectionKey, row);
    }
  }

  const projectedPayloads = new Map<KnowledgeSectionKey, Row>();
  for (const key of AI_ESTIMATOR_KNOWLEDGE_SECTION_KEYS) {
    const section = sections.get(key);
    projectedPayloads.set(key, section?.applicability === "configured"
      ? projectActiveSectionRows(key, payloadFor(section)) : {});
  }

  const overview = projectedPayloads.get("overview")!;
  const advanced = projectedPayloads.get("advanced")!;
  if (revision.category === "material" && !optionalString(overview.uomId)) {
    throw new ApiError(409, "MATERIAL_CONFIGURATION_NOT_PRICEABLE", "Configure a Work unit on this Main Line before pricing it.");
  }
  const analysisAdvanced = sections.get("advanced")?.applicability === "configured"
    ? structuredClone(advanced) : {};
  const resolvedPriority = sections.get("overview")?.applicability === "configured"
    ? await resolveConfiguredPriority(overview, session)
    : null;
  await validateRequestedMasterReferences(input, session);
  assertCompatibleReference(overview, "uomId", input.uomId);
  assertCompatibleArrayReference(overview, "surfaceIds", input.surfaceId);
  assertCompatibleModeReference(overview, advanced, input.modeId);
  filterModeConfigurations(advanced, input);
  filterModeOverrides(advanced, input);

  const pricing = projectedPayloads.get("pricing")!;
  assertSpecification(pricing, input.specificationId);
  filterSpecifications(pricing, input.specificationId);

  const resolvedUomId = input.uomId ?? optionalString(overview.uomId);
  const retainedOverviewUomId = optionalString(overview.uomId);
  const uom = resolvedUomId
    ? asRow(
        await AiEstimatorKnowledgeUomModel.findOne({
          _id: resolvedUomId,
          status: resolvedUomId === retainedOverviewUomId
            ? { $ne: "archived" }
            : "active"
        })
          .session(session)
          .lean()
          .exec()
      )
    : null;
  if (resolvedUomId && !uom) invalidReference("uomId");

  const effectivePrice = await resolveEffectivePrice(
    revisionId,
    input,
    resolvedUomId,
    evaluatedAt,
    session,
    referencedPriceVersionIds(pricing)
  );
  const taxVersion = effectivePrice
    ? asRow(
        await AiEstimatorKnowledgeTaxVersionModel.findOne({
          _id: requiredString(effectivePrice.taxVersionId),
          taxRuleId: requiredString(effectivePrice.taxRuleId),
          status: "active",
          effectiveFrom: { $lte: evaluatedAt },
          $or: [{ effectiveTo: null }, { effectiveTo: { $gt: evaluatedAt } }]
        })
          .session(session)
          .lean()
          .exec()
      )
    : null;

  const execution = projectedPayloads.get("execution")!;
  const durationResolution = resolveExecutionDuration(execution, resolvedUomId, uom);
  const calculationPreview = buildContextPreview({
    input,
    overview,
    quantityMargin: projectedPayloads.get("quantity-margin")!,
    duration: durationResolution.duration,
    uom,
    price: effectivePrice && taxVersion ? effectivePrice : null,
    taxVersion
  });

  const availability = availabilityFor(sections);
  if (basketQuality) {
    const index = availability.findIndex((entry) => entry.sectionKey === "quality");
    const hasChecks = basketQuality.parameters.length > 0;
    availability[index] = { sectionKey: "quality", state: hasChecks ? "available" : "not_configured",
      reasonCode: hasChecks ? null : "NO_ACTIVE_QUALITY_CHECKS" };
  }
  const pricingAvailabilityIndex = availability.findIndex(
    (entry) => entry.sectionKey === "pricing"
  );
  if (pricingAvailabilityIndex >= 0 && (!effectivePrice || !taxVersion)) {
    availability[pricingAvailabilityIndex] = {
      sectionKey: "pricing",
      state:
        sections.get("pricing")?.applicability === "not_applicable"
          ? "not_applicable"
          : "not_resolvable",
      reasonCode: effectivePrice
        ? "NO_EFFECTIVE_TAX_VERSION"
        : "NO_UNIQUE_EFFECTIVE_PRICE"
    };
  }
  const executionAvailabilityIndex = availability.findIndex(
    (entry) => entry.sectionKey === "execution"
  );
  if (executionAvailabilityIndex >= 0 &&
    sections.get("execution")?.applicability === "configured" &&
    durationResolution.reasonCode) {
    availability[executionAvailabilityIndex] = {
      sectionKey: "execution",
      state: "not_resolvable",
      reasonCode: durationResolution.reasonCode
    };
  }

  const contextSections: Partial<Record<KnowledgeSectionKey, unknown>> = {};
  for (const key of AI_ESTIMATOR_KNOWLEDGE_SECTION_KEYS) {
    const section = sections.get(key);
    if (!section || section.applicability !== "configured") continue;
    contextSections[key] = sanitizeSectionPayload(key, projectedPayloads.get(key)!);
    if (key === "recommendations") await resolveBudgetAlterationTargets(contextSections[key] as Row, session);
  }

  const contentDigest = currentRevision.status === "draft"
    ? createKnowledgeRevisionDigest({
        mainLineId: input.mainLineId,
        revisionNumber: requiredInteger(revision.revisionNumber),
        category: "work",
        material: revision.material as import("../domain/ai-estimator-knowledge-material.js").KnowledgeMaterialConfiguration | null | undefined,
        materialItems: revision.materialItems as import("../domain/ai-estimator-knowledge-material.js").KnowledgeMaterialItem[] | undefined,
        sections: [...sections.values()].map((section) => ({
          sectionKey: requiredString(section.sectionKey) as KnowledgeSectionKey,
          applicability: requiredString(section.applicability) as KnowledgeSectionApplicability,
          payload: payloadFor(section)
        }))
      })
    : requiredString(revision.contentDigest);
  if (basketQuality) {
    contextSections.quality = {
      parameters: await resolveQualityControlOptionNames(
        mandatoryQualityParameters(basketQuality.parameters),
        qualityControlOptionResolver,
        session
      ),
      source: { kind: "main_basket", basketId: input.mainBasketId, revisionId: basketQuality._id,
        revisionNumber: basketQuality.revisionNumber, contentDigest: basketQuality.contentDigest }
    };
  }
  return {
    lineage: {
      mainLineId: input.mainLineId,
      revisionId,
      revisionNumber: requiredInteger(revision.revisionNumber),
      priceVersionId: effectivePrice ? requiredString(effectivePrice._id) : null,
      taxVersionId: taxVersion ? requiredString(taxVersion._id) : null,
      formulaVersion: "knowledge-preview-v1",
      contentDigest,
      ...(basketQuality ? { basketQualityRevisionId: basketQuality._id, basketQualityContentDigest: basketQuality.contentDigest } : {}),
      evaluatedAt: evaluatedAt.toISOString()
    },
    availability,
    sections: {
      ...contextSections,
      overview: {
        ...(contextSections.overview as Row | undefined),
        ...(resolvedPriority ? { priority: resolvedPriority } : {}),
        basket: publicIdentity(basket),
        mainLine: { ...publicIdentity(mainLine), itemType: mainLine.itemType === "temporary" ? "temporary" : "main_line" }
      }
    },
    preview: calculationPreview,
    configuration: buildKnowledgeConfigurationContext({
      advanced: analysisAdvanced,
      uom: sections.get("overview")?.applicability === "configured" && uom
        ? { id: requiredString(uom._id), name: requiredString(uom.name), decimalScale: requiredInteger(uom.decimalScale) }
        : null,
      selectedInHouseComponentIds: input.selectedInHouseComponentIds,
      modeKind: input.modeKind,
      executionSource: input.executionSource,
      quantity: input.quantity
    })
  };
}

async function resolveQualityControlOptionNames(
  parameters: readonly Row[],
  resolver: Pick<AiEstimatorKnowledgeQualityControlOptionService, "resolveReferenceNames">,
  session: ClientSession
): Promise<Row[]> {
  const references = parameters.flatMap((parameter) => {
    const values: KnowledgeQualityControlOptionReference[] = [];
    if (isKnowledgeQualityControlOptionReference(parameter.responsibleRole)) {
      values.push(parameter.responsibleRole);
    }
    const sampling = asRow(parameter.sampling);
    if (sampling && isKnowledgeQualityControlOptionReference(sampling.unit)) {
      values.push(sampling.unit);
    }
    return values;
  });
  if (references.length === 0) return parameters.map((parameter) => structuredClone(parameter));

  const resolved = await resolver.resolveReferenceNames(references, session);
  const names = new Map(
    resolved.map((option) => [`${option.kind}:${option.id}`, option.name] as const)
  );
  const nameFor = (
    kind: KnowledgeQualityControlOptionKind,
    reference: KnowledgeQualityControlOptionReference
  ): string | undefined => names.get(`${kind}:${reference}`);

  return parameters.map((parameter) => {
    const projected = structuredClone(parameter);
    if (isKnowledgeQualityControlOptionReference(projected.responsibleRole)) {
      projected.responsibleRole = nameFor("performer", projected.responsibleRole) ??
        "Unavailable performed-by value";
    }
    const sampling = asRow(projected.sampling);
    if (sampling && isKnowledgeQualityControlOptionReference(sampling.unit)) {
      sampling.unit = nameFor("frequency", sampling.unit) ??
        "Unavailable frequency value";
    }
    return projected;
  });
}

async function resolveConfiguredPriority(
  overview: Row,
  session: ClientSession
): Promise<Row | null> {
  const priorityId = optionalString(overview.priorityId);
  if (!priorityId) return null;
  const canonical = findCanonicalKnowledgePriorityById(priorityId);
  if (!canonical) unresolvedPriority();
  const priority = asRow(
    await AiEstimatorKnowledgePriorityModel.findOne({
      _id: canonical.id,
      semanticTier: canonical.semanticTier,
      code: canonical.code,
      name: canonical.name,
      displayOrder: canonical.displayOrder,
      status: "active"
    }).session(session).lean().exec()
  );
  if (!priority) unresolvedPriority();
  return publicPriorityIdentity(priority, canonical);
}

function publicPriorityIdentity(
  row: Row,
  canonical: CanonicalKnowledgePriority
): Row {
  return {
    id: requiredString(row._id),
    tier: canonical.semanticTier,
    code: requiredString(row.code),
    name: requiredString(row.name)
  };
}

function assertSingleModeSelector(input: AiEstimatorKnowledgeContextRequest): void {
  if (input.modeId && input.modeKind) {
    throw new ApiError(
      400,
      "VALIDATION_ERROR",
      "Request validation failed.",
      { modeKind: "modeKind and modeId cannot be supplied together." }
    );
  }
  if (input.executionSource && input.modeKind !== "execution") {
    throw new ApiError(
      400,
      "VALIDATION_ERROR",
      "Request validation failed.",
      { executionSource: "executionSource requires modeKind to be execution." }
    );
  }
}

function filterModeConfigurations(
  advanced: Row,
  input: AiEstimatorKnowledgeContextRequest
): void {
  if (!Array.isArray(advanced.modeConfigurations)) return;
  if (input.modeKind) {
    advanced.modeConfigurations = activeRows(advanced.modeConfigurations).filter(
      (configuration) =>
        optionalString(configuration.modeKind) === input.modeKind &&
        (
          input.modeKind !== "execution" ||
          (
            optionalString(configuration.executionSource) !== undefined &&
            (
              !input.executionSource ||
              optionalString(configuration.executionSource) === input.executionSource
            )
          )
        )
    );
    return;
  }
  if (input.modeId) {
    advanced.modeConfigurations = activeRows(advanced.modeConfigurations).filter(
      (configuration) => optionalString(configuration.modeId) === input.modeId
    );
  }
}

function filterModeOverrides(
  advanced: Row,
  input: AiEstimatorKnowledgeContextRequest
): void {
  if (!Array.isArray(advanced.modeOverrides)) return;
  if (input.modeKind) {
    advanced.modeOverrides = [];
    return;
  }
  if (input.modeId) {
    advanced.modeOverrides = activeRows(advanced.modeOverrides).filter(
      (override) => optionalString(override.modeId) === input.modeId
    );
  }
}

async function resolveEffectivePrice(
  revisionId: string,
  input: AiEstimatorKnowledgeContextRequest,
  uomId: string | undefined,
  evaluatedAt: Date,
  session: ClientSession,
  retainedPriceVersionIds: readonly string[]
): Promise<Row | null> {
  if (retainedPriceVersionIds.length === 0) return null;
  const filter: Row = {
    _id: { $in: retainedPriceVersionIds },
    revisionId,
    status: "active",
    effectiveFrom: { $lte: evaluatedAt },
    $or: [{ effectiveTo: null }, { effectiveTo: { $gt: evaluatedAt } }]
  };
  if (uomId) filter.uomId = uomId;
  if (input.modeKind) {
    filter.modeId = { $eq: null, $exists: true };
  } else if (input.modeId) {
    filter.modeId = input.modeId;
  }
  const candidates = await AiEstimatorKnowledgePriceVersionModel.find(filter)
    .sort({ effectiveFrom: -1, _id: 1 })
    .limit(2)
    .session(session)
    .lean()
    .exec();
  return candidates.length === 1 ? asRow(candidates[0]) : null;
}

function referencedPriceVersionIds(pricing: Row): string[] {
  if (!Array.isArray(pricing.priceEntries)) return [];
  return pricing.priceEntries.flatMap((entry) => {
    const row = asRow(entry);
    return row?.operation === "reference" && typeof row.priceVersionId === "string"
      ? [row.priceVersionId]
      : [];
  });
}

function buildContextPreview(input: {
  input: AiEstimatorKnowledgeContextRequest;
  overview: Row;
  quantityMargin: Row;
  duration: CalculateKnowledgePreviewInput["duration"];
  uom: Row | null;
  price: Row | null;
  taxVersion: Row | null;
}): KnowledgePreview | null {
  const request = input.input;
  if (!input.price) return null;
  const quantityScale = input.uom ? requiredInteger(input.uom.decimalScale) : 0;
  const quantityAdjustmentBps = request.quantity
    ? applicableQuantityAdjustment(
        input.quantityMargin,
        request.quantity,
        quantityScale
      )
    : null;
  try {
    return calculateKnowledgePreview({
      priceVersionId: requiredString(input.price._id),
      taxVersionId: input.taxVersion ? requiredString(input.taxVersion._id) : null,
      unitRatePaise: requiredInteger(input.price.inputAmountPaise),
      quantityAdjustmentBps,
      quantity: request.quantity ?? null,
      quantityScale,
      wastageBps: optionalInteger(input.quantityMargin.wastageBps),
      taxRateBps: input.taxVersion
        ? requiredInteger(input.taxVersion.rateBps)
        : null,
      taxTreatment: input.taxVersion
        ? (requiredString(input.taxVersion.treatment) as KnowledgeTaxTreatment)
        : null,
      startMarginBps: optionalInteger(input.quantityMargin.startMarginBps),
      bottomMarginBps: optionalInteger(input.quantityMargin.bottomMarginBps),
      pmcMarkupBps: optionalInteger(input.quantityMargin.pmcMarkupBps),
      duration: input.duration
    });
  } catch (error) {
    if (error instanceof KnowledgeCalculationError) {
      throw new ApiError(400, "VALIDATION_ERROR", error.message, {
        context: error.code
      });
    }
    throw error;
  }
}

function applicableQuantityAdjustment(
  quantityMargin: Row,
  quantity: string,
  scale: number
): number | null {
  const slabs = Array.isArray(quantityMargin.quantitySlabs)
    ? quantityMargin.quantitySlabs
    : [];
  const requested = parseScaledDecimal(quantity, scale);
  for (const candidate of slabs) {
    const slab = asRow(candidate);
    if (!slab) continue;
    const minimum = optionalString(slab.minimumQuantity);
    const maximum = optionalString(slab.maximumQuantity);
    if (!minimum) continue;
    const lower = parseScaledDecimal(minimum, scale);
    const upper = maximum ? parseScaledDecimal(maximum, scale) : null;
    if (requested >= lower && (upper === null || requested < upper)) {
      return requiredInteger(slab.adjustmentBps);
    }
  }
  if (quantityMargin.gapBehavior === "reject" && slabs.length > 0) {
    throw new ApiError(
      422,
      "KNOWLEDGE_QUANTITY_NOT_RESOLVABLE",
      "No configured quantity rule applies."
    );
  }
  return 0;
}

function resolveExecutionDuration(
  execution: Row,
  resolvedUomId: string | undefined,
  uom: Row | null
): {
  duration: CalculateKnowledgePreviewInput["duration"];
  reasonCode: string | null;
} {
  const applicable = activeRows(execution.productivity).filter(
    (rule) => resolvedUomId !== undefined && optionalString(rule.uomId) === resolvedUomId
  );
  if (applicable.length === 0) {
    return { duration: null, reasonCode: "NO_APPLICABLE_PRODUCTIVITY_RULE" };
  }
  if (applicable.length > 1) {
    return { duration: null, reasonCode: "AMBIGUOUS_PRODUCTIVITY_RULES" };
  }
  const rule = applicable[0]!;
  const productivity = optionalString(rule.value);
  const unit = optionalString(rule.durationUnit);
  if (!productivity || !unit || !uom) {
    return { duration: null, reasonCode: "INVALID_PRODUCTIVITY_RULE" };
  }
  const productivityScale = requiredInteger(uom.decimalScale);
  try {
    parseScaledDecimal(productivity, productivityScale);
  } catch {
    return { duration: null, reasonCode: "INVALID_PRODUCTIVITY_PRECISION" };
  }
  return {
    duration: {
      productivity,
      productivityScale,
      unit: unit as KnowledgeDurationUnit,
      minimum: optionalString(rule.minimumDuration),
      maximum: optionalString(rule.maximumDuration)
    },
    reasonCode: null
  };
}

function availabilityFor(
  sections: ReadonlyMap<KnowledgeSectionKey, Row>
): KnowledgeAvailability[] {
  return AI_ESTIMATOR_KNOWLEDGE_SECTION_KEYS.map((sectionKey) => {
    const section = sections.get(sectionKey);
    if (!section) {
      return {
        sectionKey,
        state: "not_configured",
        reasonCode: "SECTION_MISSING"
      };
    }
    const applicability = section.applicability;
    if (applicability === "not_applicable") {
      return { sectionKey, state: "not_applicable", reasonCode: null };
    }
    if (applicability !== "configured") {
      return {
        sectionKey,
        state: "not_configured",
        reasonCode: "SECTION_NOT_CONFIGURED"
      };
    }
    return { sectionKey, state: "available", reasonCode: null };
  });
}

async function validateRequestedMasterReferences(
  input: AiEstimatorKnowledgeContextRequest,
  session: ClientSession
): Promise<void> {
  const [surface, mode] = await Promise.all([
    input.surfaceId
      ? AiEstimatorKnowledgeSurfaceModel.exists({ _id: input.surfaceId, status: "active" }).session(session)
      : null,
    input.modeId
      ? AiEstimatorKnowledgeModeModel.exists({ _id: input.modeId, status: "active" }).session(session)
      : null
  ]);
  if (input.surfaceId && !surface) invalidReference("surfaceId");
  if (input.modeId && !mode) invalidReference("modeId");
}

function assertCompatibleReference(
  payload: Row,
  key: string,
  requested: string | undefined
): void {
  if (!requested) return;
  const configured = optionalString(payload[key]);
  if (configured && configured !== requested) invalidReference(key);
}

function assertCompatibleArrayReference(
  payload: Row,
  key: string,
  requested: string | undefined
): void {
  if (!requested) return;
  const configured = Array.isArray(payload[key])
    ? (payload[key] as unknown[]).filter(
        (value): value is string => typeof value === "string"
      )
    : [];
  if (configured.length > 0 && !configured.includes(requested)) {
    invalidReference(key);
  }
}

function assertCompatibleModeReference(
  overview: Row,
  advanced: Row,
  requested: string | undefined
): void {
  if (!requested) return;
  const configured = new Set([
    ...(Array.isArray(overview.modeIds)
      ? overview.modeIds.filter((value): value is string => typeof value === "string")
      : []),
    ...activeRows(advanced.modeConfigurations)
      .map((configuration) => optionalString(configuration.modeId))
      .filter((modeId): modeId is string => Boolean(modeId))
  ]);
  if (configured.size > 0 && !configured.has(requested)) {
    invalidReference("modeId");
  }
}

function assertSpecification(payload: Row, requested: string | undefined): void {
  if (!requested) return;
  const configured = Array.isArray(payload.specifications)
    ? payload.specifications.some(
        (entry) => asRow(entry)?._id === requested || asRow(entry)?.id === requested
      )
    : false;
  if (!configured) invalidReference("specificationId");
}

function filterSpecifications(payload: Row, requested: string | undefined): void {
  if (!requested || !Array.isArray(payload.specifications)) return;
  payload.specifications = payload.specifications.filter((entry) => {
    const row = asRow(entry);
    return row?._id === requested || row?.id === requested;
  });
}

/** Resolve current target availability separately from the saved conditional rule. */
async function resolveBudgetAlterationTargets(payload: Row, session: ClientSession): Promise<void> {
  const rules = activeRows(payload.budgetAlterations);
  if (!rules.length) return;
  const normalized = rules.map((rule) => ({ rule, target: normalizeKnowledgeBudgetAlterationTarget(rule) }));
  const mainLineIds = normalized.flatMap(({ target }) => target?.targetKind === "main_line" && typeof target.targetId === "string" ? [target.targetId] : []);
  const subBasketIds = normalized.flatMap(({ target }) => target?.targetKind === "sub_basket" && typeof target.targetId === "string" ? [target.targetId] : []);
  const basketIds = rules.flatMap((rule) => typeof rule.targetBasketId === "string" ? [rule.targetBasketId] : []);
  const [targets, subBaskets, subBasketChildren, activeBaskets] = await Promise.all([
    AiEstimatorKnowledgeMainLineModel.find({ _id: { $in: mainLineIds } })
      .select({ _id: 1, name: 1, status: 1, itemType: 1, basketId: 1, subBasketId: 1, activeRevisionId: 1, draftRevisionId: 1 })
      .session(session).lean().exec(),
    AiEstimatorKnowledgeSubBasketModel.find({ _id: { $in: subBasketIds } })
      .select({ _id: 1, name: 1, basketId: 1 }).session(session).lean().exec(),
    AiEstimatorKnowledgeMainLineModel.find({
      subBasketId: { $in: subBasketIds },
      status: { $in: ["draft", "active"] }
    }).select({ _id: 1, basketId: 1, subBasketId: 1, itemType: 1, status: 1, activeRevisionId: 1, draftRevisionId: 1 }).session(session).lean().exec(),
    AiEstimatorKnowledgeBasketModel.find({ _id: { $in: basketIds }, status: "active" })
      .select({ _id: 1 }).session(session).lean().exec()
  ]);
  const byId = new Map(targets.map((target) => [String(target._id), target]));
  const subBasketById = new Map(subBaskets.map((target) => [String(target._id), target]));
  const activeBasketIds = new Set(activeBaskets.map((basket) => String(basket._id)));
  payload.budgetAlterations = rules.map((rule) => {
    const normalizedTarget = normalizeKnowledgeBudgetAlterationTarget(rule);
    if (normalizedTarget?.targetKind === "sub_basket") {
      const subBasketId = String(normalizedTarget.targetId ?? "");
      const target = subBasketById.get(subBasketId);
      const compatible = target && target.basketId === rule.targetBasketId && activeBasketIds.has(String(rule.targetBasketId));
      const children = compatible ? subBasketChildren.filter((child) => child.basketId === rule.targetBasketId && child.subBasketId === subBasketId) : [];
      const temporaryChildCount = children.filter((child) => child.itemType === "temporary").length;
      const availableChildCount = children.length;
      const hasIncompleteChild = children.some((child) => child.itemType === "temporary"
        || selectCurrentMainLineRevision(child)?.status !== "active");
      return { ...rule, target: compatible ? {
        kind: "sub_basket", subBasketId, name: target.name, basketId: target.basketId,
        status: availableChildCount > 0 ? "available" : "unavailable",
        availableChildCount, temporaryChildCount,
        completionRequired: availableChildCount === 0 || hasIncompleteChild
      } : {
        kind: "sub_basket", subBasketId, status: "unavailable",
        availableChildCount: 0, temporaryChildCount: 0, completionRequired: true
      } };
    }
    const target = byId.get(String(rule.targetMainLineId));
    const compatible = target && target.basketId === rule.targetBasketId
      && (target.subBasketId ?? null) === rule.targetSubBasketId
      && (target.itemType === "temporary" ? "temporary" : "catalog") === rule.targetType;
    return { ...rule, target: compatible ? {
      kind: "main_line", mainLineId: String(target._id), name: target.name,
      itemType: target.itemType === "temporary" ? "temporary" : "main_line",
      status: target.status, activeRevisionId: target.activeRevisionId ?? null,
      completionRequired: target.itemType === "temporary" ||
        selectCurrentMainLineRevision(target)?.status !== "active"
    } : { kind: "main_line", mainLineId: rule.targetMainLineId, status: "unavailable", activeRevisionId: null, completionRequired: rule.targetType === "temporary" } };
  });
}

function projectActiveSectionRows(sectionKey: KnowledgeSectionKey, payload: Row): Row {
  const projected = structuredClone(payload);
  if (sectionKey === "quality") {
    if (Array.isArray(projected.parameters)) {
      projected.parameters = mandatoryQualityParameters(projected.parameters.map(asRow).filter((row): row is Row => row !== null));
    }
    return projected;
  }
  const fields = sectionKey === "scope"
    ? ["exclusions"]
    : sectionKey === "recommendations"
      ? ["recommendations", "exclusions", "budgetAlterations"]
      : sectionKey === "execution"
          ? ["steps", "productivity"]
          : sectionKey === "advanced"
            ? ["dependencies", "modeOverrides"]
            : [];
  for (const field of fields) {
    if (Array.isArray(projected[field])) projected[field] = activeRows(projected[field]);
  }
  if (sectionKey === "execution" && Array.isArray(projected.steps)) {
    const stepIds = new Set(activeRows(projected.steps)
      .map((step) => optionalString(step.id))
      .filter((id): id is string => Boolean(id)));
    projected.steps = activeRows(projected.steps).map((step) => ({
      ...step,
      dependencyStepIds: Array.isArray(step.dependencyStepIds)
        ? step.dependencyStepIds.filter((id) => typeof id === "string" && stepIds.has(id))
        : []
    }));
  }
  return projected;
}

function activeRows(value: unknown): Row[] {
  if (!Array.isArray(value)) return [];
  return value.map(asRow).filter((row): row is Row => row !== null && row.active !== false);
}

function sanitizeSectionPayload(sectionKey: KnowledgeSectionKey, payload: Row): Row {
  if (sectionKey === "advanced") return publicAdvancedPayload(payload);
  if (sectionKey !== "pricing") return structuredClone(payload);
  const safe: Row = {};
  const publicBrands = Array.isArray(payload.brands)
    ? payload.brands
      .map(publicNamedRow)
      .filter((entry): entry is Row => entry !== null)
    : [];
  const brandsById = new Map<string, Row>();
  const seenBrandIds = new Set<string>();
  for (const value of Array.isArray(payload.brands) ? payload.brands : []) {
    const row = asRow(value);
    if (!row || !isPricingBrandId(row.id)) continue;
    if (seenBrandIds.has(row.id)) {
      brandsById.delete(row.id);
      continue;
    }
    seenBrandIds.add(row.id);
    const brand = publicNamedRow(row);
    if (brand) brandsById.set(row.id, brand);
  }
  if (Array.isArray(payload.specifications)) {
    safe.specifications = payload.specifications
      .map((specification) => publicSpecification(specification, brandsById))
      .filter((entry): entry is Row => entry !== null);
  }
  if (Array.isArray(payload.brands)) {
    safe.brands = publicBrands;
  }
  if (Object.hasOwn(payload, "technicalDescription")) {
    safe.technicalDescription = structuredClone(payload.technicalDescription);
  }
  if (Object.hasOwn(payload, "qualityLevel")) {
    safe.qualityLevel = structuredClone(payload.qualityLevel);
  }
  return safe;
}

function publicAdvancedPayload(payload: Row): Row {
  const safe: Row = {};
  if (Array.isArray(payload.dependencies)) {
    safe.dependencies = structuredClone(payload.dependencies);
  }
  if (Array.isArray(payload.modeConfigurations)) {
    safe.modeConfigurations = payload.modeConfigurations
      .map(publicModeConfiguration)
      .filter((entry): entry is Row => entry !== null);
  }
  return safe;
}

function publicModeConfiguration(value: unknown): Row | null {
  const configuration = asRow(value);
  if (!configuration) return null;
  const id = optionalString(configuration.id) ?? optionalString(configuration._id);
  if (!id || !Array.isArray(configuration.fields)) return null;
  const safe: Row = {
    id,
    fields: configuration.fields
      .map(publicModeField)
      .filter((entry): entry is Row => entry !== null)
  };
  if (configuration.modeKind === "pmc") {
    safe.modeKind = "pmc";
  } else if (
    configuration.modeKind === "execution" &&
    (configuration.executionSource === "sub_vendor" || configuration.executionSource === "in_house")
  ) {
    safe.modeKind = "execution";
    safe.executionSource = configuration.executionSource;
  }
  return safe;
}

function publicModeField(value: unknown): Row | null {
  const field = asRow(value);
  if (!field) return null;
  const id = optionalString(field.id) ?? optionalString(field._id);
  const type = optionalString(field.type);
  const label = optionalString(field.label);
  if (
    !id ||
    !type ||
    !AI_ESTIMATOR_KNOWLEDGE_MODE_FIELD_TYPES.includes(type as never) ||
    !label ||
    !Array.isArray(field.options)
  ) return null;
  return {
    id,
    type,
    label,
    options: field.options.filter((option): option is string => typeof option === "string")
  };
}

function publicSpecification(
  value: unknown,
  brandsById: ReadonlyMap<string, Row>
): Row | null {
  const row = asRow(value);
  const safe = publicNamedRow(value);
  if (!row || !safe) return null;
  if (Object.hasOwn(row, "brandId") && Object.hasOwn(row, "brandIds")) return safe;
  const brandIds = Object.hasOwn(row, "brandIds")
    ? row.brandIds
    : Object.hasOwn(row, "brandId") ? [row.brandId] : [];
  if (
    !Array.isArray(brandIds)
    || brandIds.length > AI_ESTIMATOR_KNOWLEDGE_MAX_ARRAY_ITEMS
    || !brandIds.every(isPricingBrandId)
    || new Set(brandIds).size !== brandIds.length
    || brandIds.some((id) => !brandsById.has(id))
  ) return safe;
  const brands = brandIds.map((id) => ({
    id,
    name: requiredString(brandsById.get(id)!.name)
  }));
  if (brandIds.length === 1) {
    safe.brandId = brandIds[0];
    safe.brand = brands[0];
  } else if (brandIds.length > 1) {
    safe.brandIds = [...brandIds];
    safe.brands = brands;
  }
  return safe;
}

function isPricingBrandId(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= 240 && value === value.trim();
}

function publicNamedRow(value: unknown): Row | null {
  const row = asRow(value);
  if (!row) return null;
  const id = optionalString(row.id) ?? optionalString(row._id);
  const name = optionalString(row.name);
  if (!id || !name) return null;
  const safe: Row = { id, name };
  if (Object.hasOwn(row, "description")) safe.description = row.description;
  return safe;
}

function publicIdentity(row: Row): Row {
  return {
    id: requiredString(row._id),
    name: requiredString(row.name),
    description: optionalString(row.description),
    status: requiredString(row.status)
  };
}

function payloadFor(section: Row | undefined): Row {
  return asRow(section?.payload) ?? {};
}

function asRow(value: unknown): Row | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Row)
    : null;
}

function requiredString(value: unknown): string {
  if (typeof value !== "string" || value.length === 0) unresolvedCore();
  return value;
}

function optionalString(value: unknown): string | undefined {
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

function requiredInteger(value: unknown): number {
  if (!Number.isSafeInteger(value)) unresolvedCore();
  return value as number;
}

function optionalInteger(value: unknown): number | null {
  return Number.isSafeInteger(value) ? (value as number) : null;
}

function invalidReference(field: string): never {
  throw new ApiError(
    400,
    "VALIDATION_ERROR",
    "Request validation failed.",
    { [field]: "The selected knowledge reference is incompatible." }
  );
}

function unresolvedCore(): never {
  throw new ApiError(
    422,
    "KNOWLEDGE_NOT_RESOLVABLE",
    "Required active estimation knowledge is unavailable."
  );
}

function unresolvedPriority(): never {
  throw new ApiError(
    422,
    "KNOWLEDGE_PRIORITY_NOT_RESOLVABLE",
    "Configured Main Line Priority is unavailable or invalid."
  );
}
