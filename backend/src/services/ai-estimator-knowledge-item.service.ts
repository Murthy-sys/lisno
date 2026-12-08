import { persistWorkbookMasters, type WorkbookMasterOverlay } from "./material-workbook-masters.js";
import { preserveLegacySpecificationTechnicalDetails } from "./knowledge-specification-legacy-technical.js";
import { resolveEstimateDimensionRule } from "../domain/estimate-dimensions.js";
import { isKnowledgeModeTier, isKnowledgeModeConfigurationScope, isKnowledgeModeSection, knowledgeModeTierPayload, knowledgeModeConfigurationPayloads, projectKnowledgeModeTierSection, mergeKnowledgeModeTierPayload, expandKnowledgeModeTierRows, type KnowledgeModeConfigurationScope, type KnowledgeModeTier } from "../domain/ai-estimator-knowledge-mode-tiers.js";
import { copyUninitializedTierDescriptions, initializeSavedTierDescriptions } from "../domain/ai-estimator-knowledge-tier-description-copy.js";
import { inspectStoredMarginDefaults, marginScopeKey, samePairs, validMarginChange, type StoredMarginBaseline, type PendingMarginEdit } from "../domain/ai-estimator-knowledge-margin-matrix.js";
import { readInHouseComponents } from "../domain/ai-estimator-knowledge-in-house-components.js";
import type {
  KnowledgeApplySubBasketMarginsInput, KnowledgeApplySubBasketMarginsResult, KnowledgeSubBasketMarginSummary,
  MarginCommitInput, MarginCommitResult, MarginDefault, MarginEditField, MarginMatrix, MarginPreview, MarginPreviewInput, MarginTier
} from "../contracts/ai-estimator-knowledge-sub-basket-margins.js";
import { savedMarginDeltas } from "../domain/ai-estimator-knowledge-pending-margins.js";
import { SUB_BASKET_MARGIN_MODES, subBasketMarginPatchUnavailableReason, subBasketMarginRanges, withSubBasketMarginDefaults } from "../domain/ai-estimator-knowledge-sub-basket-margins.js";
import { marginPayload, planMarginDecision, readMarginMatrixSnapshot, readSubBasketMarginSnapshot, type SubBasketMarginLine } from "./ai-estimator-knowledge-sub-basket-margins.js";
import { normalizeDesignRules } from "../domain/main-line-design-rules.js";
import { randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";

import mongoose, { type ClientSession } from "mongoose";
import {
  knowledgeMaterialBatchUpdateSchema, knowledgeMaterialConsumptionUpdateSchema, knowledgeMaterialUpdateSchema,
  materialCompleteness, normalizedMaterialItems, KNOWLEDGE_MATERIAL_MAX_ITEMS, type KnowledgeMaterialBatchUpdate,
  type KnowledgeMaterialConsumptionUpdate, type KnowledgeMaterialItem, type KnowledgeMaterialUpdate,
  type KnowledgeMaterialOption, type KnowledgeMaterialOptionKind, type KnowledgeMaterialTypeLabelUpdate,
  type MaterialSpecificationCommand, type MaterialSpecificationList
} from "../domain/ai-estimator-knowledge-material.js";
import { listMaterialOptions, createMaterialOption, ensureMaterialOption,
  updateMaterialTypeLabel, validateMaterialReferences } from "./ai-estimator-knowledge-material.service.js";
import { listMaterialSpecifications, updateMaterialSpecifications, validateMaterialItemSpecification, reconcileMaterialScopedSpecifications } from "./ai-estimator-knowledge-material-specification.service.js";
import { createMaterialName, listMaterialNames, listMaterialUnits, materialEnhancementValues,
  validateMaterialEnhancementReferences } from "./ai-estimator-knowledge-material-details.service.js";
import type { MaterialNameCreate, MaterialNameList } from "../domain/ai-estimator-knowledge-material.js";
import type { MaterialMasterOptionCreate, MaterialMasterOptionSearch, MaterialMasterOptionUpdate } from "../domain/material-master-options.js";
import { searchMaterialMasterOptions, createMaterialMasterOption, updateMaterialMasterOption } from "./material-master-options.service.js";

import type {
  KnowledgeCompletenessSummary,
  KnowledgeItemListItem,
  KnowledgeTemporaryMainLineReference,
  KnowledgeQuantitySlab,
  KnowledgeSlabRate,
  KnowledgeRevision,
  KnowledgeSectionEnvelope,
  KnowledgeSectionMutationEnvelope,
  KnowledgeTierDescriptionInitializationInput,
  KnowledgeTierDescriptionInitializationResult
} from "../contracts/ai-estimator-knowledge.js";
import {
  calculateSlabRateEstimatedCost,
  deriveTaxAmounts,
  KnowledgeCalculationError,
  parseScaledDecimal
} from "../domain/ai-estimator-knowledge-calculation.js";
import {
  AI_ESTIMATOR_KNOWLEDGE_FIXED_GST_POLICY,
  fixedGstRuleDocument,
  fixedGstVersionDocument,
  isExactFixedGstRule,
  isExactFixedGstVersion
} from "../domain/ai-estimator-knowledge-fixed-gst.js";
import {
  countConfiguredKnowledgeWorkspaceTabs,
  createKnowledgeRevisionDigest,
  deriveKnowledgeCompleteness
} from "../domain/ai-estimator-knowledge-completeness.js";
import {
  AI_ESTIMATOR_KNOWLEDGE_MAX_SHORT_TEXT,
  AI_ESTIMATOR_KNOWLEDGE_QUANTITY_GAP_BEHAVIORS,
  AI_ESTIMATOR_KNOWLEDGE_SECTION_KEYS,
  createKnowledgeContentDigest,
  createKnowledgePriceScopeKey,
  normalizeKnowledgeIdentity,
  type KnowledgeQuantityGapBehavior,
  type KnowledgeSectionApplicability,
  type KnowledgeSectionKey
} from "../domain/ai-estimator-knowledge.js";
import {
  findCanonicalKnowledgePriorityById,
  type CanonicalKnowledgePriority
} from "../domain/ai-estimator-knowledge-priority.js";
import { normalizeKnowledgeBudgetAlterationTarget } from "../domain/ai-estimator-knowledge-recommendation.js";
import {
  assertValidKnowledgeSectionPayload,
  inheritedModeCopyIssues,
  preservedModeNamespaceIssues,
  findOverlappingEffectiveWindows,
  KnowledgeValidationError,
  validateAcyclicGraph,
  validateKnowledgeSectionPayload,
  validateQuantitySlabs,
  type KnowledgeCompletenessSectionInput,
  type KnowledgeValidationIssue
} from "../domain/ai-estimator-knowledge-validation.js";
import { ApiError } from "../middleware/errors.js";
import { AiEstimatorKnowledgeSubBasketModel } from "../models/AiEstimatorKnowledgeSubBasket.js";
import { AiEstimatorKnowledgeMarginOperationModel } from "../models/AiEstimatorKnowledgeMarginOperation.js";
import { AiEstimatorKnowledgeBasketModel } from "../models/AiEstimatorKnowledgeBasket.js";
import { AiEstimatorKnowledgeMainLineModel } from "../models/AiEstimatorKnowledgeMainLine.js";
import { cascadeDeleteMainLines, stripReferencesToDeleted } from "./ai-estimator-knowledge-cascade.js";
import { AiEstimatorKnowledgeModeModel } from "../models/AiEstimatorKnowledgeMode.js";
import { AiEstimatorKnowledgePriceVersionModel } from "../models/AiEstimatorKnowledgePriceVersion.js";
import { AiEstimatorKnowledgePriorityModel } from "../models/AiEstimatorKnowledgePriority.js";
import { AiEstimatorKnowledgeRevisionModel } from "../models/AiEstimatorKnowledgeRevision.js";
import { AiEstimatorKnowledgeSectionModel } from "../models/AiEstimatorKnowledgeSection.js";
import { AiEstimatorKnowledgeSurfaceModel } from "../models/AiEstimatorKnowledgeSurface.js";
import { AiEstimatorKnowledgeTaxRuleModel } from "../models/AiEstimatorKnowledgeTaxRule.js";
import { AiEstimatorKnowledgeTaxVersionModel } from "../models/AiEstimatorKnowledgeTaxVersion.js";
import { AiEstimatorKnowledgeUomModel } from "../models/AiEstimatorKnowledgeUom.js";
import { AiEstimatorKnowledgeVendorModel } from "../models/AiEstimatorKnowledgeVendor.js";
import { vendorActivation } from "./vendor-readiness.service.js";
import type { AuditAction } from "../domain/audit-actions.js";
import type { AuditService } from "./audit.service.js";
import type { PublicUser } from "./auth.service.js";
import {
  aiEstimatorKnowledgeActorGuard, aiEstimatorKnowledgeMaterialActorGuard,
  type AiEstimatorKnowledgeActorGuard
} from "./ai-estimator-knowledge-actor.js";
import {
  allocateAiEstimatorKnowledgeDisplayOrder,
  createAiEstimatorKnowledgeMainLineDisplayOrderScope,
  observeExplicitAiEstimatorKnowledgeDisplayOrder
} from "./ai-estimator-knowledge-display-order.service.js";
import { systemClock, type Clock } from "./workflow.js";
import { readBasketQualityRevisions, type AiEstimatorKnowledgeBasketQualityRevision } from "./ai-estimator-knowledge-basket-quality.js";

type Row = Record<string, unknown>;

export interface KnowledgePaginationInput {
  readonly limit: number;
  readonly offset: number;
}

export interface KnowledgePage<T> {
  readonly items: T[];
  readonly total: number;
}

export interface KnowledgeMainLineInput {
  readonly itemType?: "main_line" | "temporary";
  readonly subBasketId?: string;
  readonly subBasketName?: string;
  readonly name: string;
  readonly description?: string | null;
  readonly displayOrder?: number;
}

export interface KnowledgeDraftSubBasketGuard {
  readonly subBasketId: string;
  readonly expectedVersion: number;
}

export interface KnowledgeDraftItemGuard {
  readonly basketId: string;
  readonly subBasketId: null;
}

export interface KnowledgeMainLineUpdateInput extends Partial<Omit<KnowledgeMainLineInput, "subBasketId" | "subBasketName" | "itemType">> {
  readonly estimationVisibility?: "internal" | "external";
  readonly expectedVersion: number;
  readonly draftSubBasketGuard?: KnowledgeDraftSubBasketGuard;
  readonly draftItemGuard?: KnowledgeDraftItemGuard;
}

export interface KnowledgeExpectedVersionInput {
  readonly expectedVersion: number;
  readonly reason?: string;
}

export interface KnowledgeMainLineDeleteInput extends KnowledgeExpectedVersionInput {
  readonly draftSubBasketGuard?: KnowledgeDraftSubBasketGuard;
  readonly draftItemGuard?: KnowledgeDraftItemGuard;
}

export interface KnowledgeSectionUpdateInput {
  readonly marginEdits?: readonly MarginEditField[];
  readonly modeTier?: KnowledgeModeConfigurationScope;
  readonly expectedVersion: number;
  readonly expectedAggregateVersion?: number;
  readonly applicability?: KnowledgeSectionApplicability;
  readonly payload: Row;
}

export interface KnowledgeItemFilters {
  readonly search?: string;
  readonly basketId?: string;
  readonly status?: string;
  readonly priorityId?: string;
  readonly modeId?: string;
  readonly surfaceId?: string;
  readonly uomId?: string;
  readonly vendorId?: string;
}

export interface AiEstimatorKnowledgeItemDetail extends KnowledgeItemListItem {
  readonly activeRevision: KnowledgeRevision | null;
  readonly draftRevision: KnowledgeRevision | null;
  readonly blockers: KnowledgeCompletenessSummary["blockers"];
  readonly warnings: KnowledgeCompletenessSummary["warnings"];
}

/** A deleted Main Line has no row left to return, so the receipt stands in for it. */
export interface AiEstimatorKnowledgeMainLineDeletionResult {
  readonly mainLineId: string;
  readonly deleted: true;
  readonly deletedAt: string;
}

export interface AiEstimatorKnowledgeItemService {
  updateMaterialTypeLabel(actor: PublicUser, materialTypeId: string, input: KnowledgeMaterialTypeLabelUpdate): Promise<KnowledgeMaterialOption>;
  listMaterialSpecifications(actor: PublicUser, materialTypeId: string): Promise<MaterialSpecificationList>;
  listMaterialNames(actor: PublicUser, filters: MaterialNameList): ReturnType<typeof listMaterialNames>;
  searchMaterialMasterOptions(actor: PublicUser, filters: MaterialMasterOptionSearch): ReturnType<typeof searchMaterialMasterOptions>;
  createMaterialMasterOption(actor: PublicUser, input: MaterialMasterOptionCreate): ReturnType<typeof createMaterialMasterOption>;
  updateMaterialMasterOption(actor: PublicUser, optionId: string, input: MaterialMasterOptionUpdate): ReturnType<typeof updateMaterialMasterOption>;
  createMaterialName(actor: PublicUser, input: MaterialNameCreate): ReturnType<typeof createMaterialName>;
  listMaterialUnits(actor: PublicUser): ReturnType<typeof listMaterialUnits>;
  updateMaterialSpecifications(actor: PublicUser, materialTypeId: string, input: MaterialSpecificationCommand): Promise<MaterialSpecificationList>;
  validateMaterialConfigurationBatch(actor: PublicUser, mainLineId: string, revisionId: string, input: KnowledgeMaterialBatchUpdate, overlay?: WorkbookMasterOverlay): Promise<void>;
  createWorkbookMastersInSession(actor: PublicUser, masters: WorkbookMasterOverlay, session: ClientSession): Promise<void>;
  saveMaterialConfigurationBatchInSession(actor: PublicUser, mainLineId: string, revisionId: string, input: KnowledgeMaterialBatchUpdate, session: ClientSession): Promise<void>;
  saveMaterialConsumption(actor: PublicUser, mainLineId: string, revisionId: string, itemId: string,
    input: KnowledgeMaterialConsumptionUpdate): Promise<AiEstimatorKnowledgeItemDetail>;
  updateMaterialConfiguration(actor: PublicUser, mainLineId: string, revisionId: string, input: KnowledgeMaterialUpdate,
    procurement?: boolean, enableMaterialEngine?: boolean): Promise<AiEstimatorKnowledgeItemDetail>;
  listMaterialOptions(actor: PublicUser, kind: KnowledgeMaterialOptionKind, mainLineId?: string, procurement?: boolean): Promise<{ items: KnowledgeMaterialOption[] }>;
  createMaterialOption(actor: PublicUser, input: { kind: KnowledgeMaterialOptionKind; name: string }, procurement?: boolean): Promise<KnowledgeMaterialOption>;
  getMarginMatrix(actor: PublicUser, basketId: string, subBasketId: string, inHouseScope?: "sub_basket"): Promise<MarginMatrix>;
  previewMarginDecision(actor: PublicUser, basketId: string, subBasketId: string, input: MarginPreviewInput): Promise<MarginPreview>;
  commitMarginDecision(actor: PublicUser, basketId: string, subBasketId: string, input: MarginCommitInput): Promise<MarginCommitResult>;
  getSubBasketMargins(actor: PublicUser, basketId: string, subBasketId: string, modeTier?: KnowledgeModeConfigurationScope, inHouseScope?: "sub_basket"): Promise<KnowledgeSubBasketMarginSummary>;
  applySubBasketMargins(actor: PublicUser, basketId: string, subBasketId: string, input: KnowledgeApplySubBasketMarginsInput): Promise<KnowledgeApplySubBasketMarginsResult>;

  listMainLines(
    actor: PublicUser,
    basketId: string,
    filters: { search?: string; includeArchived?: boolean; subBasketId?: string; ungrouped?: boolean },
    pagination: KnowledgePaginationInput,
    procurement?: boolean
  ): Promise<KnowledgePage<Row>>;
  createMainLine(
    actor: PublicUser,
    basketId: string,
    input: KnowledgeMainLineInput
  ): Promise<AiEstimatorKnowledgeItemDetail>;
  updateMainLine(
    actor: PublicUser,
    mainLineId: string,
    input: KnowledgeMainLineUpdateInput
  ): Promise<AiEstimatorKnowledgeItemDetail>;
  permanentlyDeleteMainLine(
    actor: PublicUser,
    mainLineId: string,
    input: KnowledgeMainLineDeleteInput
  ): Promise<AiEstimatorKnowledgeMainLineDeletionResult>;
  listItems(
    actor: PublicUser,
    filters: KnowledgeItemFilters,
    pagination: KnowledgePaginationInput
  ): Promise<KnowledgePage<KnowledgeItemListItem>>;
  getItem(actor: PublicUser, mainLineId: string, procurement?: boolean): Promise<AiEstimatorKnowledgeItemDetail>;
  history(
    actor: PublicUser,
    mainLineId: string,
    pagination: KnowledgePaginationInput
  ): Promise<KnowledgePage<KnowledgeRevision>>;
  createRevision(
    actor: PublicUser,
    mainLineId: string,
    input: KnowledgeExpectedVersionInput
  ): Promise<AiEstimatorKnowledgeItemDetail>;
  getSection(
    actor: PublicUser,
    mainLineId: string,
    revisionId: string,
    sectionKey: KnowledgeSectionKey,
    modeTier?: KnowledgeModeConfigurationScope
  ): Promise<KnowledgeSectionEnvelope<Row>>;
  updateSection(
    actor: PublicUser,
    mainLineId: string,
    revisionId: string,
    sectionKey: KnowledgeSectionKey,
    input: KnowledgeSectionUpdateInput
  ): Promise<KnowledgeSectionMutationEnvelope<Row>>;
  initializeTierDescriptions(
    actor: PublicUser,
    mainLineId: string,
    revisionId: string,
    input: KnowledgeTierDescriptionInitializationInput
  ): Promise<KnowledgeTierDescriptionInitializationResult>;
  activate(
    actor: PublicUser,
    mainLineId: string,
    revisionId: string,
    input: KnowledgeExpectedVersionInput
  ): Promise<AiEstimatorKnowledgeItemDetail>;
  deactivate(
    actor: PublicUser,
    mainLineId: string,
    input: KnowledgeExpectedVersionInput
  ): Promise<AiEstimatorKnowledgeItemDetail>;
  duplicate(
    actor: PublicUser,
    mainLineId: string,
    input: KnowledgeExpectedVersionInput & { name?: string }
  ): Promise<AiEstimatorKnowledgeItemDetail>;
}

export interface AiEstimatorKnowledgeItemServiceDependencies {
  readonly audit: Pick<AuditService, "appendInMongoTransaction">;
  readonly actorGuard?: AiEstimatorKnowledgeActorGuard;
  readonly now?: Clock;
  readonly uuid?: () => string;
}

type MarginSnapshot = Awaited<ReturnType<typeof readMarginMatrixSnapshot>>;

// Draft creation uses strict nested schemas. Mongoose's document-reset hook can mask an
// abort with a synthetic "__v" error. This command returns plain data and rebuilds every
// document on driver retries, so it only needs the driver's transaction and session lifetime.
function runMarginCommit<T>(work: (session: ClientSession) => Promise<T>): Promise<T> {
  return mongoose.connection.getClient().withSession(session => session.withTransaction(() => work(session)));
}

function checkDecisionScope(snapshot: MarginSnapshot, input: MarginPreviewInput) {
  const baseline = snapshot.subBasket.marginBaseline as StoredMarginBaseline | undefined;
  const stored = inspectStoredMarginDefaults(baseline);
  const scopes = input.decision.kind === "approve" ? [input.decision.candidate] : input.decision.changes;
  const blocked = stored.problems.find(problem => !problem.repairTier || !input.inHouseScope ||
    !scopes.some(scope => scope.mode === "in_house" && scope.tier === problem.repairTier));
  if (blocked) throw new ApiError(409, "SUB_BASKET_MARGINS_UNAVAILABLE", `${blocked.reason} Review and repair that baseline before saving.`);
  if (input.inHouseScope) return;
  if (scopes.some(scope => scope.mode === "in_house" && stored.sharedInHouseDefaults.some(row => row.tier === scope.tier))) {
    throw new ApiError(409, "VERSION_CONFLICT", "This tier uses shared In-house margins. Reopen its margin panel to review the shared impact.");
  }
}

async function persistMarginBaseline(snapshot: MarginSnapshot, defaults: MarginDefault[], actorId: string,
  occurredAt: Date, session: ClientSession, operationId?: string): Promise<void> {
  const { basketId, subBasketId, baselineVersion } = snapshot.matrix;
  const prior = snapshot.subBasket.marginBaseline as StoredMarginBaseline | undefined;
  const priorDefaults = inspectStoredMarginDefaults(prior);
  const shared = new Map(priorDefaults.sharedInHouseDefaults.map(row => [row.tier, row]));
  // Projected suggestions and choices have no stored authority until that tier is explicitly reviewed.
  const legacy = new Map(snapshot.legacyDefaults.map(row => [marginScopeKey(row), row]));
  // An older viewer sees the shared percentages projected onto components. Keep the original
  // component baselines on disk when applying a decision to a different tier or mode.
  for (const row of priorDefaults.defaults) {
    if (row.mode === "in_house" && shared.has(row.tier)) legacy.set(marginScopeKey(row), row);
  }
  for (const value of defaults) {
    if (value.mode === "in_house" && !value.component) {
      if (value.resolution === "shared") shared.set(value.tier, value);
    } else if (value.mode !== "in_house" || !shared.has(value.tier)) {
      legacy.set(marginScopeKey(value), value);
    }
  }
  const storedRow = ({ tier, mode, ranges, provenance, component }: MarginDefault) =>
    ({ tier, mode, ranges, provenance, ...(component ? { component } : {}) });
  const stored = await AiEstimatorKnowledgeSubBasketModel.updateOne(
    { _id: subBasketId, basketId, version: snapshot.subBasket.version },
    {
      $set: {
        marginBaseline: {
          version: baselineVersion + 1, defaults: [...legacy.values()].map(storedRow),
          ...(shared.size ? { sharedInHouseDefaults: [...shared.values()].map(storedRow) } : {}),
          updatedById: actorId, updatedAt: occurredAt, ...(operationId ? { operationId } : {})
        },
        updatedById: actorId
      },
      $inc: { version: 1 }
    },
    { session, runValidators: true }
  ).exec();
  if (!stored.matchedCount) versionConflict();
}

async function fenceMarginLines(lines: SubBasketMarginLine[], basketId: string, subBasketId: string, session: ClientSession) {
  for (const { line } of lines) {
    const locked = await AiEstimatorKnowledgeMainLineModel.updateOne(
      { _id: line._id, version: line.version, basketId, subBasketId },
      { $inc: { dependencyEpoch: 1 } }, { session, timestamps: false }
    ).exec();
    if (locked.matchedCount !== 1) versionConflict();
  }
}

async function clearResolvedMarginEdits(entry: SubBasketMarginLine, keep: (edit: PendingMarginEdit) => boolean, session: ClientSession) {
  const previous = entry.pending ?? [];
  const remaining = previous.filter(keep);
  if (remaining.length === previous.length) return;
  // The caller already fenced this line in this transaction. Removing a notification does not edit its revision.
  const result = await AiEstimatorKnowledgeMainLineModel.updateOne({ _id: entry.line._id, basketId: entry.line.basketId, subBasketId: entry.line.subBasketId },
    { $set: { pendingMarginEdits: remaining } }, { session, timestamps: false, runValidators: true }).exec();
  if (result.matchedCount !== 1) versionConflict();
}

function applyReviewedMarginsToCopiedDraft(mainLineId: string, active: Row, draft: Row, preview: MarginPreview) {
  const owner = { basketId: preview.basketId, subBasketId: preview.subBasketId };
  const patches = new Map<MarginTier, Row>();
  for (const impact of preview.impacts) {
    if (!impact.affected.some(line => line.mainLineId === mainLineId)) continue;
    const reviewed = knowledgeModeTierPayload(marginPayload(active), impact.tier);
    const copied = knowledgeModeTierPayload(marginPayload(draft), impact.tier);
    if (!isDeepStrictEqual(subBasketMarginRanges(reviewed, impact.mode), subBasketMarginRanges(copied, impact.mode))) versionConflict();
    const ranges = impact.componentChanges
      ? impact.componentChanges.filter(row => row.mainLineId === mainLineId).flatMap(row => impact.ranges.map(pair => ({ ...pair, component: row.component })))
      : impact.ranges.map(pair => ({ ...pair, ...(impact.component ? { component: impact.component } : {}) }));
    // Copying a revision cleans obsolete references. Apply only the reviewed margins to that normalized draft.
    const next = withSubBasketMarginDefaults(patches.get(impact.tier) ?? copied, impact.mode, ranges, owner, { allowIncompleteMargins: true });
    if (!next) versionConflict();
    patches.set(impact.tier, next);
  }
  return patches;
}

export function createAiEstimatorKnowledgeItemService(
  dependencies: AiEstimatorKnowledgeItemServiceDependencies
): AiEstimatorKnowledgeItemService {
  const actorGuard = dependencies.actorGuard ?? aiEstimatorKnowledgeActorGuard;
  const now = dependencies.now ?? systemClock;
  const uuid = dependencies.uuid ?? randomUUID;

  async function createRevisionInSession(actor: PublicUser, mainLineId: string, input: KnowledgeExpectedVersionInput, session: ClientSession, procurement = false): Promise<string> {
    const storedActor = await (procurement ? aiEstimatorKnowledgeMaterialActorGuard : actorGuard).requireMutationActor(actor, session);
    const line = asRow(
      await AiEstimatorKnowledgeMainLineModel.findById(mainLineId)
        .session(session)
        .lean()
        .exec()
    );
    if (!line || line.status === "archived") notFound();
    if (requiredInteger(line.version) !== input.expectedVersion) versionConflict();
    if (optionalString(line.draftRevisionId)) {
      throw new ApiError(409, "DRAFT_ALREADY_EXISTS", "Continue editing the existing Draft revision.");
    }
    const sourceRevisionId = optionalString(line.activeRevisionId);
    if (!sourceRevisionId) {
      throw new ApiError(409, "ACTIVE_REVISION_REQUIRED", "No Active revision is available to copy.");
    }
    const latest = asRow(
      await AiEstimatorKnowledgeRevisionModel.findOne({ mainLineId })
        .sort({ revisionNumber: -1, _id: 1 })
        .session(session)
        .lean()
        .exec()
    );
    const occurredAt = now();
    const revisionId = knowledgeId("revision", uuid());
    const revisionNumber = requiredInteger(latest?.revisionNumber) + 1;
    const sourceSectionDocuments = await AiEstimatorKnowledgeSectionModel.find({
      mainLineId,
      revisionId: sourceRevisionId
    }).session(session).lean().exec();
    const sourcePriceDocuments = await AiEstimatorKnowledgePriceVersionModel.find({
      mainLineId,
      revisionId: sourceRevisionId
    }).sort({ priceEntryId: 1, versionNumber: 1, _id: 1 }).session(session).lean().exec();
    const sourceSections = sourceSectionDocuments.map((row) => asRow(row)!);
    // Reject malformed history before cloning child records or appending their audits.
    const inheritedAdvanced = payloadFor(sourceSections.find((row) => row.sectionKey === "advanced"));
    const inheritedIssues = inheritedModeCopyIssues(inheritedAdvanced);
    if (inheritedIssues.length > 0) invalidRevisionSectionRules(inheritedIssues);
    const priceReferences = await cloneRevisionPrices({
      sourcePrices: sourcePriceDocuments.map((row) => asRow(row)!),
      targetMainLineId: mainLineId,
      targetRevisionId: revisionId,
      actorId: storedActor.id,
      occurredAt,
      session,
      uuid,
      audit: dependencies.audit,
      reviewRequired: false,
      remapPriceEntryIds: false
    });
    const copiedSections = copyRevisionSections(
      sourceSections, priceReferences, uuid, false, !procurement && line.itemType === "temporary"
    );
    if (!procurement) await removeMissingCopiedRelationships(copiedSections, session);
    await coordinateCopiedBasketReferences(copiedSections, session);
    await coordinateCopiedSurfaceReferences(copiedSections, session, false);
    const sourceRevision = await AiEstimatorKnowledgeRevisionModel.findOne({ _id: sourceRevisionId, mainLineId }).session(session).lean().exec();
    const category = sourceRevision?.category ?? "work";
    const material = sourceRevision?.material ?? null;
    const completeness = category === "material" ? materialCompleteness(material, sourceRevision?.materialItems) : completenessForRows(mainLineId, copiedSections);
    await AiEstimatorKnowledgeRevisionModel.create([{
      _id: revisionId,
      mainLineId,
      revisionNumber,
      status: "draft",
      sourceRevisionId,
      category,
      material,
      ...(sourceRevision?.materialItems !== undefined ? { materialItems: sourceRevision.materialItems } : {}),
      contentDigest: null,
      completeness,
      version: 1,
      createdById: storedActor.id,
      updatedById: storedActor.id,
      createdAt: occurredAt,
      updatedAt: occurredAt
    }], { session });
    await AiEstimatorKnowledgeSectionModel.insertMany(
      AI_ESTIMATOR_KNOWLEDGE_SECTION_KEYS.map((sectionKey) => {
        const source = copiedSections.find((row) => row.sectionKey === sectionKey);
        const copiedSection = new AiEstimatorKnowledgeSectionModel({
          _id: knowledgeId(`section-${sectionKey}`, uuid()),
          mainLineId,
          revisionId,
          sectionKey,
          applicability: source?.applicability ?? "not_configured",
          payload: structuredClone(payloadFor(source)),
          version: 1,
          createdById: storedActor.id,
          updatedById: storedActor.id,
          createdAt: occurredAt,
          updatedAt: occurredAt
        });
        // Only this unchanged Active-to-Draft copy may retain historical values for repair.
        // Normal section saves, activation and duplication keep strict validation.
        if (sectionKey === "advanced") {
          copiedSection.$locals.allowInheritedScopeSelectionConflict = true;
          copiedSection.$locals.inheritedLisnoMarginPayload = structuredClone(payloadFor(source));
        }
        return copiedSection;
      }),
      { session }
    );
    const updated = await AiEstimatorKnowledgeMainLineModel.findOneAndUpdate(
      { _id: mainLineId, version: input.expectedVersion, draftRevisionId: null },
      {
        $set: { draftRevisionId: revisionId, updatedById: storedActor.id, updatedAt: occurredAt },
        $inc: { version: 1 }
      },
      { new: true, session }
    ).lean().exec();
    if (!updated) versionConflict();
    await dependencies.audit.appendInMongoTransaction({
      actorId: storedActor.id,
      action: "ai_estimator_knowledge_revision_created",
      entityType: "ai_estimator_knowledge_revision",
      entityId: revisionId,
      occurredAt: occurredAt.toISOString(),
      newValues: { mainLineId, sourceRevisionId, revisionNumber, aggregateVersion: input.expectedVersion + 1 }
    }, session);
    return revisionId;
  }

  async function persistSectionInSession({ actorId, mainLineId, revisionId, sectionKey, section,
    previousRootPayload, storedPayload, rootApplicability, expectedVersion, expectedAggregateVersion,
    modeTier, occurredAt, auditDetails, pendingMarginEdits }: {
      actorId: string; mainLineId: string; revisionId: string; sectionKey: KnowledgeSectionKey; section: Row;
      previousRootPayload: Row; storedPayload: Row; rootApplicability: KnowledgeSectionApplicability;
      expectedVersion: number; expectedAggregateVersion: number; modeTier: KnowledgeModeConfigurationScope;
      occurredAt: Date; auditDetails: Row; pendingMarginEdits?: PendingMarginEdit[];
    }, session: ClientSession): Promise<{ section: Row; aggregateVersion: number }> {
    const updatedSection = await AiEstimatorKnowledgeSectionModel.findOneAndUpdate(
      { _id: section._id, version: expectedVersion, revisionId },
      {
        $set: {
          applicability: rootApplicability,
          payload: storedPayload,
          updatedById: actorId,
          updatedAt: occurredAt
        },
        $inc: { version: 1 }
      },
      { new: true, runValidators: true, session }
    ).lean().exec();
    if (!updatedSection) versionConflict();
    const updatedLine = await AiEstimatorKnowledgeMainLineModel.findOneAndUpdate(
      { _id: mainLineId, version: expectedAggregateVersion, draftRevisionId: revisionId },
      { $set: { updatedById: actorId, updatedAt: occurredAt, ...(pendingMarginEdits ? { pendingMarginEdits } : {}) }, $inc: { version: 1 } },
      { new: true, session, runValidators: true }
    ).lean().exec();
    if (!updatedLine) versionConflict();

    const rows = (await AiEstimatorKnowledgeSectionModel.find({ mainLineId, revisionId })
      .session(session).lean().exec()).map((row) => asRow(row)!);
    await validateRevisionRelationships(mainLineId, rows, session, {
      updatedSectionKey: sectionKey,
      updatedModeTier: modeTier,
      previousPayload: previousRootPayload
    });
    const currentRevision = await AiEstimatorKnowledgeRevisionModel.findById(revisionId).session(session).lean().exec();
    const completeness = currentRevision?.category === "material" ? materialCompleteness(currentRevision.material, currentRevision.materialItems) : completenessForRows(mainLineId, rows);
    await AiEstimatorKnowledgeRevisionModel.updateOne(
      { _id: revisionId, status: "draft" },
      {
        $set: { completeness, updatedById: actorId, updatedAt: occurredAt },
        $inc: { version: 1 }
      },
      { session }
    ).exec();
    await dependencies.audit.appendInMongoTransaction({
      actorId,
      action: "ai_estimator_knowledge_section_updated",
      entityType: "ai_estimator_knowledge_section",
      entityId: requiredString(section._id),
      occurredAt: occurredAt.toISOString(),
      oldValues: { mainLineId, revisionId, sectionKey, sectionVersion: expectedVersion, aggregateVersion: expectedAggregateVersion },
      newValues: { sectionVersion: expectedVersion + 1, aggregateVersion: expectedAggregateVersion + 1, ...auditDetails }
    }, session);
    return {
      section: asRow(updatedSection)!,
      aggregateVersion: requiredInteger(asRow(updatedLine)!.version)
    };
  }

  async function updateSectionInSession(actor: PublicUser, mainLineId: string, revisionId: string, sectionKey: KnowledgeSectionKey, input: KnowledgeSectionUpdateInput, session: ClientSession, marginDefaults?: Row): Promise<{ section: Row; aggregateVersion: number }> {
    const modeTier = validateModeTierRequest(sectionKey, input.modeTier, input.payload);
    validateSectionPayloadOrThrow(sectionKey, input.payload);
    const storedActor = await actorGuard.requireMutationActor(actor, session);
    const lineDocument = await AiEstimatorKnowledgeMainLineModel.findById(mainLineId)
      .session(session).lean().exec();
    const revisionDocument = await AiEstimatorKnowledgeRevisionModel.findOne({ _id: revisionId, mainLineId })
      .session(session).lean().exec();
    const sectionDocument = await AiEstimatorKnowledgeSectionModel.findOne({ mainLineId, revisionId, sectionKey })
      .session(session).lean().exec();
    const line = asRow(lineDocument);
    const revision = asRow(revisionDocument);
    let section = asRow(sectionDocument);
    if (!line || !revision) notFound();
    const lazyDesignSection = !section && sectionKey === "design";
    if (lazyDesignSection) section = virtualDesignSection(mainLineId, revisionId, revision);
    if (!section) notFound();
    if (line.itemType === "temporary" && !TEMPORARY_ITEM_SECTIONS.includes(sectionKey)) {
      throw new ApiError(400, "VALIDATION_ERROR", "Temporary items support only Overview, Mode, Recommendation & Exclusions, Quality Parameters and Design.");
    }
    const temporaryRecommendations = line.itemType === "temporary" && sectionKey === "recommendations";
    if (revision.status !== "draft" || line.draftRevisionId !== revisionId) immutableHistory();
    if (requiredInteger(section.version) !== input.expectedVersion) versionConflict();
    const expectedAggregateVersion = input.expectedAggregateVersion ?? requiredInteger(line.version);
    if (requiredInteger(line.version) !== expectedAggregateVersion) versionConflict();

    const occurredAt = now();
    if (lazyDesignSection) {
      const [created] = await AiEstimatorKnowledgeSectionModel.create([{
        _id: knowledgeId("section-design", uuid()), mainLineId, revisionId, sectionKey,
        applicability: "not_configured", payload: {}, version: 1,
        createdById: storedActor.id, updatedById: storedActor.id,
        createdAt: occurredAt, updatedAt: occurredAt
      }], { session });
      section = asRow(created.toObject())!;
    }
    const previousRootPayload = payloadFor(section);
    const previousPayload = isKnowledgeModeSection(sectionKey) ? knowledgeModeTierPayload(previousRootPayload, modeTier) : previousRootPayload;
    const persistedPayload = sectionKey === "pricing" && modeTier === "signature"
      ? await materializePriceCommands({
          mainLineId,
          revisionId,
          payload: input.payload,
          previousPayload,
          actorId: storedActor.id,
          occurredAt,
          session,
          uuid,
          audit: dependencies.audit
        })
      : sectionKey === "pricing"
        ? preserveTypedSpecificationCompatibility(previousPayload, input.payload)
      : sectionKey === "design"
        ? normalizeDesignRules(input.payload) as unknown as Row
      : sectionKey === "advanced"
        ? preserveModeConfigurationCompatibility(previousPayload, input.payload)
      : sectionKey === "recommendations"
        ? normalizeRecommendationPayload(input.payload)
        : structuredClone(input.payload);
    preserveLegacySpecificationTechnicalDetails(previousPayload, persistedPayload);
    if (sectionKey === "overview") await fenceDimensionUom(persistedPayload, session);
    await coordinateNewDesignVendorReference(sectionKey, previousPayload, persistedPayload, session);
    await coordinateNewBasketReferences(
      sectionKey,
      previousPayload,
      persistedPayload,
      session
    );
    await coordinateNewModeConfigurationReferences(
      sectionKey,
      previousPayload,
      persistedPayload,
      session
    );
    await coordinateNewPriorityReferences(
      sectionKey,
      previousPayload,
      persistedPayload,
      session
    );
    await coordinateNewSurfaceReferences(
      sectionKey,
      previousPayload,
      persistedPayload,
      session
    );
    await coordinateNewSlabRateUomReferences(
      sectionKey,
      previousPayload,
      persistedPayload,
      session
    );
    /* Temporary recommendations are now applicable, including when an old
       client echoes their historical "not applicable" section flag. */
    const storedApplicability: KnowledgeSectionApplicability =
      input.applicability === "not_applicable" && !temporaryRecommendations
        ? "not_applicable"
        : hasKnowledgeSectionContent(persistedPayload)
          ? "configured"
          : "not_configured";
    let storedPayload = isKnowledgeModeSection(sectionKey)
      ? mergeKnowledgeModeTierPayload(previousRootPayload, modeTier, persistedPayload, storedApplicability) : persistedPayload;
    let rootApplicability = (modeTier === "signature" ? storedApplicability : section.applicability) as KnowledgeSectionApplicability;
    let copiedDescriptionTiers: KnowledgeModeTier[] = [];
    if (sectionKey === "advanced" && !marginDefaults && isKnowledgeModeTier(modeTier)
      && typeof persistedPayload.modeDescription === "string" && persistedPayload.modeDescription.trim()
      && persistedPayload.modeDescription !== previousPayload.modeDescription) {
      const overview = asRow(await AiEstimatorKnowledgeSectionModel.findOne({ mainLineId, revisionId, sectionKey: "overview" })
        .session(session).lean().exec());
      if (!overview) notFound();
      const copied = copyUninitializedTierDescriptions({
        previousPayload: previousRootPayload, payload: storedPayload, rootApplicability,
        sourceApplicability: storedApplicability, modeTier, overviewPayload: payloadFor(overview)
      });
      storedPayload = copied.payload;
      rootApplicability = copied.rootApplicability;
      copiedDescriptionTiers = copied.copiedTiers;
    }
    validatePreservedModeNamespaces(sectionKey, storedPayload, previousRootPayload, modeTier);
    let pendingMarginEdits: PendingMarginEdit[] | undefined;
    let manualMarginChanges: ReturnType<typeof savedMarginDeltas> = [];
    if (!marginDefaults && sectionKey === "advanced" && isKnowledgeModeTier(modeTier) && typeof line.subBasketId === "string") {
      const owner = { basketId: requiredString(line.basketId), subBasketId: line.subBasketId };
      const previous = projectKnowledgeModeTierSection(section, modeTier);
      const deltas = savedMarginDeltas(modeTier, owner, previousPayload, persistedPayload, previous.applicability === "configured",
        storedApplicability === "configured", input.marginEdits);
      manualMarginChanges = deltas.filter(delta => delta.manual);
      if (deltas.length) {
        const snapshot = await readMarginMatrixSnapshot(owner.basketId, owner.subBasketId, session, "sub_basket");
        // Preserve an established first-line default even if the form indirectly changed a margin.
        const changingLegacySource = previous.applicability === "configured" && snapshot.lines[0]?.line._id === mainLineId && deltas.some(delta =>
          delta.previous.some(pair => pair.minimumBps !== null && pair.maximumBps !== null));
        if (!snapshot.matrix.baselineVersion && (manualMarginChanges.length || changingLegacySource)) {
          await coordinateMainLineBasketDependency(owner.basketId, session);
          await fenceMarginLines(snapshot.lines, owner.basketId, owner.subBasketId, session);
          await persistMarginBaseline(snapshot, snapshot.legacyDefaults, storedActor.id, occurredAt, session);
        }
        const entry = snapshot.lines.find(row => row.line._id === mainLineId);
        if (!entry) versionConflict();
        const eligible = new Set(snapshot.matrix.exceptions.filter(row => row.mainLineId === mainLineId).flatMap(row => row.proposals ?? [row]).map(marginScopeKey));
        const edits = new Map((entry.pending ?? []).filter(edit => eligible.has(marginScopeKey(edit))).map(edit => [marginScopeKey(edit), edit]));
        for (const delta of deltas) {
          const key = marginScopeKey(delta.scope);
          const priorEdit = edits.get(key);
          edits.delete(key);
          const baseline = snapshot.matrix.defaults.find(row => row.mode === delta.scope.mode && row.tier === delta.scope.tier);
          const previous = delta.previous.flatMap(({ key, minimumBps, maximumBps }) =>
            minimumBps !== null && maximumBps !== null ? [{ key, minimumBps, maximumBps }] : []);
          const original = priorEdit?.originalRanges ?? (validMarginChange({ ...delta.scope, ranges: previous }) ? previous : undefined);
          const comparison = baseline?.ranges.length ? baseline.ranges : original;
          if (delta.manual && !samePairs(delta.ranges, comparison ?? [])) {
            edits.set(key, { ...delta.scope, ranges: delta.ranges, ...(original ? { originalRanges: original } : {}),
              revisionId, sectionVersion: input.expectedVersion + 1, actorId: storedActor.id });
          }
        }
        pendingMarginEdits = [...edits.values()];
      }
    }
    return persistSectionInSession({ actorId: storedActor.id, mainLineId, revisionId, sectionKey, section,
      previousRootPayload, storedPayload, rootApplicability, expectedVersion: input.expectedVersion,
      expectedAggregateVersion, modeTier, occurredAt, pendingMarginEdits,
      auditDetails: { modeTier, applicability: storedApplicability,
        ...(manualMarginChanges.length ? { basketId: line.basketId, subBasketId: line.subBasketId,
          manualMarginEdits: manualMarginChanges.map(({ scope, previous, ranges }) => ({ ...scope, previous, ranges })) } : {}),
        ...(copiedDescriptionTiers.length ? { copiedDescriptionTiers } : {}), ...(marginDefaults ? { marginDefaults } : {}) }
    }, session);
  }

  function parseMaterialBatch(input: KnowledgeMaterialBatchUpdate) {
    const parsed = knowledgeMaterialBatchUpdateSchema.safeParse(input);
    if (!parsed.success) throw new ApiError(400, "VALIDATION_ERROR", "The Material item batch is invalid.",
      Object.fromEntries(parsed.error.issues.map(issue => {
        const [key, index, branch, ...path] = issue.path;
        const id = key === "itemChanges" && typeof index === "number" && Array.isArray(input?.itemChanges)
          ? input.itemChanges[index]?.id : undefined;
        const field = typeof id === "string" && /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,159}$/u.test(id)
          ? ["items", id, ...(branch === "value" ? path : issue.path.slice(2))].join(".")
          : issue.path.join(".");
        return [field, issue.message];
      })));
    return { ...parsed.data, category: "material" as const };
  }

  async function saveMaterialInSession(actor: PublicUser, mainLineId: string, requestedRevisionId: string,
    command: KnowledgeMaterialUpdate & { itemChanges?: KnowledgeMaterialBatchUpdate["itemChanges"];
      consumptionChange?: { itemId: string; consumption: KnowledgeMaterialConsumptionUpdate["consumption"] } },
    session: ClientSession, procurement: boolean, preview = false, enableMaterialEngine = true, overlay: WorkbookMasterOverlay = []): Promise<void> {
    const guard = procurement ? aiEstimatorKnowledgeMaterialActorGuard : actorGuard;
    const authorized = preview ? await guard.requireReadActor(actor, session) : await guard.requireMutationActor(actor, session);
    const changes = command.itemChanges ?? (command.itemChange ? [command.itemChange] : []);
    const selection = command.brandSelection;
    const consumptionChange = command.consumptionChange;
    if (procurement && (command.category !== "material" || !(changes.length || selection) ||
      changes.some(change => change.operation !== "remove" && change.value.pricePaise !== undefined) ||
      selection?.newItemDetails?.pricePaise !== undefined || selection?.editedItemDetails?.pricePaise !== undefined ||
      Object.values(selection?.brandItemDetails ?? {}).some(details => details.pricePaise !== undefined))) {
      throw new ApiError(400, "VALIDATION_ERROR", "Provide a Material item change without pricing.");
    }
    let line = asRow(await AiEstimatorKnowledgeMainLineModel.findById(mainLineId).session(session).lean().exec());
    if (!line) notFound();
    let revisionId = requestedRevisionId;
    let expectedVersion = command.expectedVersion;
    const canOpenDraft = (procurement || consumptionChange) && !line.draftRevisionId &&
      line.activeRevisionId === requestedRevisionId && line.status !== "archived";
    if (canOpenDraft && !preview) {
      revisionId = await createRevisionInSession(actor, mainLineId, { expectedVersion }, session, true);
      expectedVersion += 1;
      line = asRow(await AiEstimatorKnowledgeMainLineModel.findById(mainLineId).session(session).lean().exec());
    }
    const revision = asRow(await AiEstimatorKnowledgeRevisionModel.findOne({ _id: revisionId, mainLineId }).session(session).lean().exec());
    if (!line || !revision) notFound();
    if (line.status === "archived" || !(preview && canOpenDraft ||
      line.draftRevisionId === revisionId && revision.status === "draft")) immutableHistory();
    if (line.version !== expectedVersion) versionConflict();
    const category = procurement || changes.length || selection || consumptionChange ? revision.category ?? "work" : command.category;
    if (command.material !== undefined && revision.materialItems !== undefined) {
      throw new ApiError(409, "MATERIAL_ITEMS_CLIENT_UPDATE_REQUIRED", "Refresh Configuration before saving Material items with this client.");
    }
    let material = command.material ?? revision.material ?? null;
    let materialItems = revision.materialItems as KnowledgeMaterialItem[] | undefined;
    const beforeItems = normalizedMaterialItems(revision.material as KnowledgeRevision["material"], materialItems);
    const packLabels = new Set<string>();

    function protectMappedItem(previous: KnowledgeMaterialItem | undefined, next?: KnowledgeMaterialItem) {
      if (previous?.consumption && (!next || previous.brandId !== next.brandId || previous.materialTypeId !== next.materialTypeId ||
        (next.details !== undefined && previous.details?.materialId !== next.details.materialId))) {
        throw new ApiError(409, "MATERIAL_CONSUMPTION_IN_USE", "Remove the Work consumption mapping before changing or removing this Material item.",
          { [`items.${previous.id}.consumption`]: "A Super Admin must remove the Work consumption mapping first." });
      }
    }
    function checkVariantBrand(rows: readonly KnowledgeMaterialItem[], variant: KnowledgeMaterialItem, parent?: KnowledgeMaterialItem) {
      if (parent?.brandId === variant.brandId || rows.some(row => row.id !== variant.id &&
        row.materialTypeId === variant.materialTypeId && row.materialGroupId === variant.materialGroupId && row.brandId === variant.brandId)) {
        throw new ApiError(409, "MATERIAL_VARIANT_BRAND_ALREADY_EXISTS", "Choose a different brand for this Material variant.",
          { [`items.${variant.id}.brandId`]: "This Material group already has that brand." });
      }
    }
    async function validateRow(row: KnowledgeMaterialItem, previous?: KnowledgeMaterialItem, manageConsumption = false) {
      if (!manageConsumption) protectMappedItem(previous, row);
      try {
        const enhanced = materialEnhancementValues(row, previous, authorized, enableMaterialEngine, command.itemChanges === undefined);
        await validateMaterialReferences(enhanced, mainLineId, session, preview ? overlay : []);
        const withConsumption = !manageConsumption && previous?.consumption ? { ...enhanced, consumption: previous.consumption } : enhanced;
        const withValidatedDetails = await validateMaterialEnhancementReferences(withConsumption, previous, mainLineId, session, !preview, enableMaterialEngine, preview ? overlay : []);
        const normalized = await validateMaterialItemSpecification(withValidatedDetails, previous, session, false, mainLineId);
        if (normalized.consumption && normalized.packQuantity && normalized.consumption.materialUnit !== normalized.packQuantity.unit) {
          throw new ApiError(422, "MATERIAL_CONSUMPTION_UNIT_MISMATCH", "Use the same material unit for pack quantity and Work consumption.",
            { [manageConsumption ? "consumption.materialUnit" : "packQuantity.unit"]: "Use the saved material unit." });
        }
        if (normalized.packSize) packLabels.add(normalized.packSize);
        return normalized;
      } catch (error) {
        if (error instanceof ApiError) throw new ApiError(error.status, error.code, error.message,
          Object.fromEntries(Object.entries(error.fields ?? {}).map(([key, value]) => [`items.${row.id}.${key}`, value])));
        throw error;
      }
    }
    if (changes.length) {
      materialItems = [...beforeItems];
      for (const change of changes) {
        const index = materialItems.findIndex(item => item.id === change.id);
        if (change.operation === "add") {
          if (index !== -1) throw new ApiError(409, "MATERIAL_ITEM_ALREADY_EXISTS", "This Material item was already added. Refresh saved items before continuing.",
            { [`items.${change.id}.id`]: "This Material item already exists." });
          if (materialItems.length >= KNOWLEDGE_MATERIAL_MAX_ITEMS) throw new ApiError(422, "MATERIAL_ITEM_LIMIT", `A Main Line can contain at most ${KNOWLEDGE_MATERIAL_MAX_ITEMS} Material items.`,
            { [`items.${change.id}.id`]: "The Main Line has reached the Material item limit." });
          const variantOfId = change.variantOfId ?? (enableMaterialEngine && change.value.details?.materialId
            ? materialItems.find(item => item.materialTypeId === change.value.materialTypeId &&
                item.details?.materialId === change.value.details?.materialId)?.id
            : undefined);
          if (variantOfId) {
            if (!enableMaterialEngine) throw new ApiError(404, "NOT_FOUND", "Material variants are unavailable.");
            const parentIndex = materialItems.findIndex(item => item.id === variantOfId);
            const parent = materialItems[parentIndex];
            if (!parent || parent.materialTypeId !== change.value.materialTypeId ||
                parent.details?.materialId !== change.value.details?.materialId) {
              throw new ApiError(422, "INVALID_MATERIAL_VARIANT_PARENT", "Choose a saved Material item of the same type on this Main Line.",
                { [`items.${change.id}.variantOfId`]: "The selected parent is unavailable for this variant." });
            }
            const materialGroupId = parent.materialGroupId ?? uuid();
            const variant = { ...change.value, id: change.id, materialGroupId };
            checkVariantBrand(materialItems, variant, parent);
            materialItems.push(await validateRow(variant));
            if (!parent.materialGroupId) materialItems[parentIndex] = { ...parent, materialGroupId };
          } else materialItems.push(await validateRow({ ...change.value, id: change.id }));
        } else {
          if (index === -1) throw new ApiError(404, "MATERIAL_ITEM_NOT_FOUND", "The selected Material item no longer exists. Refresh saved items.",
            { [`items.${change.id}.id`]: "This Material item no longer exists." });
          const previous = materialItems[index]!;
          if (change.operation === "remove") {
            protectMappedItem(previous);
            materialItems.splice(index, 1);
          } else {
            const next = {
              ...change.value, id: change.id,
              ...(previous.materialTypeId === change.value.materialTypeId &&
                previous.materialGroupId && (change.value.details === undefined ||
                  previous.details?.materialId === change.value.details.materialId) ? { materialGroupId: previous.materialGroupId } : {}),
              ...(procurement && previous.pricePaise !== undefined ? { pricePaise: previous.pricePaise } : {})
            };
            if (next.materialGroupId && next.brandId !== previous.brandId) checkVariantBrand(materialItems, next);
            materialItems[index] = await validateRow(next, previous);
          }
        }
      }
      material = null;
    }
    if (selection) {
      const selected = new Set(selection.brandIds);
      const edited = selection.editedItemId ? beforeItems.find(row => row.id === selection.editedItemId) : undefined;
      if (selection.editedItemId && !edited) throw new ApiError(404, "MATERIAL_ITEM_NOT_FOUND", "The selected Material item no longer exists. Refresh saved items.");
      const retainedEditBrand = edited?.brandId && selected.has(edited.brandId) ? edited.brandId : undefined;
      const newDetails = selection.newItemDetails;
      const editedDetails = selection.editedItemDetails ?? newDetails;
      const sameMaterial = (row: KnowledgeMaterialItem) => row.materialTypeId === selection.materialTypeId &&
        row.details?.materialId === selection.materialId;
      materialItems = beforeItems.filter(row => {
        const retained = row.id === edited?.id ? Boolean(retainedEditBrand)
          : !sameMaterial(row) || !row.brandId || selected.has(row.brandId);
        if (!retained) protectMappedItem(row);
        return retained;
      });
      const savedBrands = new Set(materialItems.map(row => row.id === edited?.id && retainedEditBrand
        ? retainedEditBrand : sameMaterial(row) ? row.brandId : undefined));
      const newBrands = selection.brandIds.filter(brandId => !savedBrands.has(brandId));
      if (Object.keys(selection.brandItemDetails ?? {}).some(brandId => !newBrands.includes(brandId))) {
        throw new ApiError(422, "INVALID_MATERIAL_VARIANT_SCOPE", "Edit a saved brand variant through its own Material row.");
      }
      if (materialItems.length + newBrands.length > KNOWLEDGE_MATERIAL_MAX_ITEMS) {
        throw new ApiError(422, "MATERIAL_ITEM_LIMIT", `A Main Line can contain at most ${KNOWLEDGE_MATERIAL_MAX_ITEMS} Material items.`);
      }
      await validateMaterialReferences({ materialTypeId: selection.materialTypeId }, mainLineId, session);
      const namedPeers = selection.materialId ? materialItems.filter(sameMaterial) : [];
      const oldGroupId = (edited && sameMaterial(edited) ? edited.materialGroupId : undefined) ??
        namedPeers.find(row => row.materialGroupId)?.materialGroupId;
      const groupedCount = selection.materialId
        ? namedPeers.length + newBrands.length + Number(Boolean(edited && retainedEditBrand && !sameMaterial(edited)))
        : newBrands.length + Number(Boolean(retainedEditBrand));
      const groupId = enableMaterialEngine ? oldGroupId ?? (groupedCount > 1 ? uuid() : undefined) : undefined;
      if (selection.materialId && groupId) {
        materialItems = materialItems.map(row => sameMaterial(row) && !row.materialGroupId ? { ...row, materialGroupId: groupId } : row);
      }
      const editedGroupId = groupId ?? oldGroupId;
      if (retainedEditBrand && edited) {
        if (!editedDetails) throw new ApiError(400, "VALIDATION_ERROR", "Enter details for the edited Material item.");
        if ((editedDetails.details ?? edited.details)?.materialId !== selection.materialId) {
          throw new ApiError(422, "INVALID_MATERIAL_VARIANT_SCOPE", "Choose one Material Name for the selected brands.");
        }
        const index = materialItems.findIndex(row => row.id === edited.id);
        materialItems[index] = await validateRow({ ...editedDetails, ...(editedGroupId ? { materialGroupId: editedGroupId } : {}),
          id: edited.id, brandId: retainedEditBrand, materialTypeId: selection.materialTypeId,
          ...(procurement && edited.pricePaise !== undefined ? { pricePaise: edited.pricePaise } : {}) }, edited);
      }
      for (const brandId of newBrands) {
        const brandDetails = selection.brandItemDetails?.[brandId] ?? newDetails;
        if (!brandDetails) throw new ApiError(400, "VALIDATION_ERROR", "Enter item details for the new brands.");
        if (brandDetails.details?.materialId !== selection.materialId) {
          throw new ApiError(422, "INVALID_MATERIAL_VARIANT_SCOPE", "Choose one Material Name for the selected brands.");
        }
        materialItems.push(await validateRow({ ...brandDetails, ...(groupId ? { materialGroupId: groupId } : {}),
          id: uuid(), brandId, materialTypeId: selection.materialTypeId }));
      }
      material = null;
    }
    if (command.material !== undefined) {
      const { id: _legacyId, ...fields } = await validateRow({ ...command.material, id: "legacy-material" }, beforeItems[0]);
      material = fields;
    }
    if (consumptionChange) {
      const index = beforeItems.findIndex(item => item.id === consumptionChange.itemId);
      if (index < 0) throw new ApiError(404, "MATERIAL_ITEM_NOT_FOUND", "The selected Material item no longer exists. Refresh saved items.");
      const previous = beforeItems[index]!;
      const { consumption: _priorConsumption, ...item } = previous;
      const { consumption } = consumptionChange;
      if (consumption) {
        const overview = asRow(await AiEstimatorKnowledgeSectionModel.findOne({ mainLineId, revisionId, sectionKey: "overview" })
          .session(session).lean().exec());
        if (payloadFor(overview ?? undefined).uomId !== consumption.workUomId ||
          (await AiEstimatorKnowledgeUomModel.updateOne({ _id: consumption.workUomId, status: "active" },
            { $inc: { dependencyEpoch: 1 } }, { session, timestamps: false })).modifiedCount !== 1) {
          throw new ApiError(422, "INVALID_MATERIAL_WORK_UOM", "Use the Main Line's current active Work unit.",
            { "consumption.workUomId": "Select the Main Line's current active Work unit." });
        }
      }
      materialItems = [...beforeItems];
      materialItems[index] = await validateRow(consumption ? { ...item, consumption } : item, previous, true);
      material = null;
    }
    if (enableMaterialEngine && materialItems && (changes.length || selection)) {
      materialItems = await reconcileMaterialScopedSpecifications(materialItems, beforeItems, session, command.itemChanges === undefined);
    }
    const afterItems = normalizedMaterialItems(material as KnowledgeRevision["material"], materialItems);
    if (preview) return;
    const occurredAt = now();
    for (const label of packLabels) await ensureMaterialOption({ kind: "pack_size", name: label }, authorized.id, session, dependencies.audit, occurredAt);
    const rows = (await AiEstimatorKnowledgeSectionModel.find({ mainLineId, revisionId }).session(session).lean().exec()).map(row => asRow(row)!);
    const completeness = category === "material" ? materialCompleteness(material as KnowledgeRevision["material"], materialItems) : completenessForRows(mainLineId, rows);
    const changed = await AiEstimatorKnowledgeRevisionModel.updateOne({ _id: revisionId, mainLineId, status: "draft", version: revision.version }, {
      $set: { category, material, ...(materialItems !== undefined ? { materialItems } : {}), completeness, updatedById: authorized.id, updatedAt: occurredAt }, $inc: { version: 1 }
    }, { session, runValidators: true });
    if (changed.modifiedCount !== 1) versionConflict();
    const aggregate = await AiEstimatorKnowledgeMainLineModel.updateOne({ _id: mainLineId, draftRevisionId: revisionId, version: expectedVersion }, {
      $set: { updatedById: authorized.id, updatedAt: occurredAt }, $inc: { version: 1 }
    }, { session, runValidators: true });
    if (aggregate.modifiedCount !== 1) versionConflict();
    await advanceDirectSubBasketAggregateForLine({ line, actorId: authorized.id, occurredAt, session });
    await dependencies.audit.appendInMongoTransaction({ actorId: authorized.id, action: "ai_estimator_knowledge_material_configuration_updated",
      entityType: "ai_estimator_knowledge_revision", entityId: revisionId, occurredAt: occurredAt.toISOString(),
      oldValues: { category: revision.category ?? "work", material: revision.material ?? null, materialItems: beforeItems, aggregateVersion: expectedVersion },
      newValues: { mainLineId, category, material, materialItems: afterItems,
        ...(changes.length === 1 ? { itemOperation: changes[0]!.operation, itemId: changes[0]!.id } : {}),
        ...(command.itemChanges ? { itemOperations: changes.map(({ operation, id }) => ({ operation, itemId: id })) } : {}),
        ...(consumptionChange ? { itemOperation: "save_consumption", itemId: consumptionChange.itemId } : {}),
        ...(selection ? { itemOperation: "select_brands", ...(selection.editedItemId ? { itemId: selection.editedItemId } : {}), materialTypeId: selection.materialTypeId } : {}), aggregateVersion: expectedVersion + 1 } }, session);
  }

  return {
    async getMarginMatrix(actor, basketId, subBasketId, inHouseScope) {
      return mongoose.connection.transaction(async session => {
        await actorGuard.requireReadActor(actor, session);
        return (await readMarginMatrixSnapshot(basketId, subBasketId, session, inHouseScope)).matrix;
      });
    },

    async listMaterialOptions(actor, kind, mainLineId, procurement) {
      return listMaterialOptions(actor, kind, mainLineId, procurement ? aiEstimatorKnowledgeMaterialActorGuard : actorGuard);
    },
    async createMaterialOption(actor, input, procurement) {
      return createMaterialOption(actor, input, procurement ? aiEstimatorKnowledgeMaterialActorGuard : actorGuard, dependencies.audit, now);
    },
    async updateMaterialTypeLabel(actor, materialTypeId, input) {
      return updateMaterialTypeLabel(actor, materialTypeId, input, actorGuard, dependencies.audit, now);
    },
    async listMaterialNames(actor, filters) {
      return listMaterialNames(actor, filters);
    },
    async searchMaterialMasterOptions(actor, filters) {
      return searchMaterialMasterOptions(actor, filters);
    },
    async createMaterialMasterOption(actor, input) {
      return createMaterialMasterOption(actor, input, dependencies.audit, now);
    },
    async updateMaterialMasterOption(actor, optionId, input) {
      return updateMaterialMasterOption(actor, optionId, input, dependencies.audit, now);
    },
    async createMaterialName(actor, input) {
      return createMaterialName(actor, input, dependencies.audit, now);
    },
    async listMaterialUnits(actor) {
      return listMaterialUnits(actor);
    },
    async listMaterialSpecifications(actor, materialTypeId) {
      return listMaterialSpecifications(actor, materialTypeId);
    },
    async updateMaterialSpecifications(actor, materialTypeId, input) {
      return updateMaterialSpecifications(actor, materialTypeId, input, actorGuard, dependencies.audit, now);
    },
    async createWorkbookMastersInSession(actor, masters, session) {
      await persistWorkbookMasters(actor, masters, session, dependencies.audit, now);
    },
    async validateMaterialConfigurationBatch(actor, mainLineId, revisionId, input, overlay) {
      const command = parseMaterialBatch(input);
      await mongoose.connection.transaction(session =>
        saveMaterialInSession(actor, mainLineId, revisionId, command, session, true, true, true, overlay));
    },
    async saveMaterialConfigurationBatchInSession(actor, mainLineId, revisionId, input, session) {
      if (!session.inTransaction()) throw new Error("Material batch writes require an existing Mongo transaction.");
      await saveMaterialInSession(actor, mainLineId, revisionId, parseMaterialBatch(input), session, true);
    },
    async saveMaterialConsumption(actor, mainLineId, revisionId, itemId, input) {
      const parsed = knowledgeMaterialConsumptionUpdateSchema.safeParse(input);
      if (!parsed.success) throw new ApiError(400, "VALIDATION_ERROR", "Enter valid Work consumption.",
        Object.fromEntries(parsed.error.issues.map(issue => [issue.path.join("."), issue.message])));
      await withItemCreationTransaction(session => saveMaterialInSession(actor, mainLineId, revisionId, {
        category: "material", expectedVersion: parsed.data.expectedVersion,
        consumptionChange: { itemId, consumption: parsed.data.consumption }
      }, session, false));
      return getItemAfterMutation(actor, mainLineId, actorGuard);
    },
    async updateMaterialConfiguration(actor, mainLineId, revisionId, input, procurement = false, enableMaterialEngine = true) {
      const parsed = knowledgeMaterialUpdateSchema.safeParse(input);
      if (!parsed.success) throw new ApiError(400, "VALIDATION_ERROR", "Material configuration is invalid.");
      const command = parsed.data;
      const guard = procurement ? aiEstimatorKnowledgeMaterialActorGuard : actorGuard;
      const save = (session: ClientSession) =>
        saveMaterialInSession(actor, mainLineId, revisionId, command, session, procurement, false, enableMaterialEngine);
      if (procurement) await withItemCreationTransaction(save);
      else await mongoose.connection.transaction(save);
      return getItemAfterMutation(actor, mainLineId, guard);
    },

    async previewMarginDecision(actor, basketId, subBasketId, input) {
      return mongoose.connection.transaction(async session => {
        await actorGuard.requireReadActor(actor, session);
        const snapshot = await readMarginMatrixSnapshot(basketId, subBasketId, session, input.inHouseScope);
        checkDecisionScope(snapshot, input);
        if (snapshot.matrix.versionToken !== input.versionToken) versionConflict();
        return planMarginDecision(snapshot, input).preview;
      });
    },

    async commitMarginDecision(actor, basketId, subBasketId, input) {
      if (!input.operationId || input.operationId.length > 128 || !/^[a-f0-9]{64}$/u.test(input.reviewToken)) {
        invalid("operationId", "Review the margin change before confirming.");
      }
      return runMarginCommit(async session => {
        const { id: actorId } = await actorGuard.requireMutationActor(actor, session);
        await coordinateMainLineBasketDependency(basketId, session);
        const { operationId, decision, versionToken } = input;
        const receiptId = createKnowledgeContentDigest({ actorId, basketId, subBasketId, operationId });
        const requestDigest = createKnowledgeContentDigest(input);
        // Check the exact prior command before checking its now-consumed snapshot token.
        const receipt = asRow(await AiEstimatorKnowledgeMarginOperationModel.findById(receiptId).session(session).lean().exec());
        if (receipt) {
          if (!await AiEstimatorKnowledgeSubBasketModel.exists({ _id: subBasketId, basketId }).session(session).exec()) notFound();
          if (receipt.requestDigest !== requestDigest) versionConflict();
          return { basketId, subBasketId, operationId, alreadyApplied: true, updatedMainLineIds: stringArray(receipt.updatedMainLineIds) };
        }
        const snapshot = await readMarginMatrixSnapshot(basketId, subBasketId, session, input.inHouseScope);
        checkDecisionScope(snapshot, input);
        if (snapshot.matrix.versionToken !== versionToken) versionConflict();
        const { preview, patches, defaults } = planMarginDecision(snapshot, input);
        if (preview.reviewToken !== input.reviewToken) versionConflict();
        if (preview.impacts.some(impact => impact.blockers.length)) {
          throw new ApiError(409, "SUB_BASKET_MARGINS_UNAVAILABLE", "Resolve the blocked Main Lines before applying these margins.");
        }
        await fenceMarginLines(snapshot.lines, basketId, subBasketId, session);
        const occurredAt = now();
        const updatedMainLineIds: string[] = [];
        for (const entry of snapshot.lines) {
          const { line, section: reviewedSection } = entry;
          const mainLineId = requiredString(line._id);
          await clearResolvedMarginEdits(entry, edit => !preview.impacts.some(impact => {
            if (impact.componentChanges) {
              if (edit.mode !== "in_house" || edit.tier !== impact.tier) return false;
              const matches = (component: typeof edit.component) => component?.basketId === edit.component?.basketId && component?.subBasketId === edit.component?.subBasketId;
              if (impact.componentChanges.some(row => row.mainLineId === mainLineId && matches(row.component))) return true;
              return samePairs(impact.ranges, edit.ranges) && snapshot.matrix.exceptions.some(group => group.mainLineId === mainLineId
                && group.tier === edit.tier && group.proposals?.some(proposal => matches(proposal.component) && samePairs(proposal.ranges, edit.ranges)));
            }
            return marginScopeKey(impact) === marginScopeKey(edit) && !samePairs(impact.previous, impact.ranges)
              && (samePairs(impact.ranges, edit.ranges) || impact.affected.some(target => target.mainLineId === mainLineId));
          }), session);
          let byTier = patches.get(mainLineId);
          if (!byTier?.size) continue;
          if (!line.draftRevisionId) {
            await createRevisionInSession(actor, mainLineId, { expectedVersion: requiredInteger(line.version) }, session);
          }
          const draft = asRow(await AiEstimatorKnowledgeMainLineModel.findById(mainLineId).session(session).lean().exec());
          if (!draft) notFound();
          const revisionId = requiredString(draft.draftRevisionId);
          let section = asRow(await AiEstimatorKnowledgeSectionModel.findOne({ mainLineId, revisionId, sectionKey: "advanced" })
            .session(session).lean().exec());
          if (!section || !reviewedSection) notFound();
          let aggregateVersion = requiredInteger(draft.version);
          if (!line.draftRevisionId) byTier = applyReviewedMarginsToCopiedDraft(mainLineId, reviewedSection, section, preview);
          for (const [modeTier, payload] of byTier) {
            const updated = await updateSectionInSession(actor, mainLineId, revisionId, "advanced", {
              modeTier, expectedVersion: requiredInteger(section.version), expectedAggregateVersion: aggregateVersion, payload
            }, session, { operationId, basketId, subBasketId });
            aggregateVersion = updated.aggregateVersion;
            section = updated.section;
          }
          updatedMainLineIds.push(mainLineId);
        }
        let auditEventId: string | null = null;
        const establishesShared = preview.impacts.some(impact => impact.componentChanges &&
          snapshot.matrix.defaults.find(row => row.tier === impact.tier && row.mode === "in_house")?.resolution !== "shared");
        const repairsBaseline = inspectStoredMarginDefaults(snapshot.subBasket.marginBaseline as StoredMarginBaseline | undefined).problems.length > 0;
        if (repairsBaseline || establishesShared || updatedMainLineIds.length || preview.impacts.some(impact => !samePairs(impact.previous, impact.ranges))) {
          await persistMarginBaseline(snapshot, defaults, actorId, occurredAt, session, operationId);
          const candidate = decision.kind === "approve"
            ? snapshot.lines.find(entry => entry.line._id === decision.candidate.mainLineId) : undefined;
          const audit = await dependencies.audit.appendInMongoTransaction({
            actorId,
            action: decision.kind === "approve" ? "ai_estimator_knowledge_sub_basket_margin_exception_approved" : "ai_estimator_knowledge_sub_basket_margins_updated",
            entityType: "ai_estimator_knowledge_sub_basket", entityId: subBasketId, occurredAt: occurredAt.toISOString(),
            oldValues: { baselineVersion: snapshot.matrix.baselineVersion },
            newValues: {
              operationId, basketId, subBasketId, decision, ...(input.inHouseScope ? { inHouseScope: input.inHouseScope } : {}), updatedMainLineIds,
              baselineVersion: snapshot.matrix.baselineVersion + 1, impacts: preview.impacts,
              ...(candidate ? { candidateRevisionId: candidate.revision?._id, candidateSectionVersion: candidate.section?.version } : {})
            }
          }, session);
          auditEventId = audit.id;
        }
        await AiEstimatorKnowledgeMarginOperationModel.create([{
          _id: receiptId, requestDigest, updatedMainLineIds, auditEventId
        }], { session });
        return { basketId, subBasketId, operationId, alreadyApplied: false, updatedMainLineIds };
      });
    },

    async getSubBasketMargins(actor, basketId, subBasketId, modeTier = "signature", inHouseScope) {
      if (!isKnowledgeModeConfigurationScope(modeTier)) invalid("modeTier", "Select a valid Mode tier.");
      return mongoose.connection.transaction(async (session) => {
        await actorGuard.requireReadActor(actor, session);
        return (await readSubBasketMarginSnapshot(basketId, subBasketId, session, modeTier, inHouseScope)).summary;
      });
    },

    async applySubBasketMargins(actor, basketId, subBasketId, input) {
      if (!SUB_BASKET_MARGIN_MODES.includes(input.mode) || !/^[a-f0-9]{64}$/u.test(input.versionToken)
        || (input.targetMainLineId !== undefined && (typeof input.targetMainLineId !== "string" || !input.targetMainLineId.length
          || input.targetMainLineId.length > 128 || input.targetMainLineId.trim() !== input.targetMainLineId))) {
        throw new ApiError(400, "VALIDATION_ERROR", "Select a margin type and refresh the Sub-Basket before applying defaults.");
      }
      return mongoose.connection.transaction(async (session) => {
        await actorGuard.requireMutationActor(actor, session);
        await coordinateMainLineBasketDependency(basketId, session);
        const snapshot = await readSubBasketMarginSnapshot(basketId, subBasketId, session);
        if (snapshot.summary.versionToken !== input.versionToken) {
          throw new ApiError(409, "VERSION_CONFLICT", "The Sub-Basket changed. Refresh its margins and review the mismatches again.");
        }
        const selected = snapshot.summary.modes[input.mode];
        const targeted = input.targetMainLineId !== undefined;
        const target = targeted ? snapshot.lines.find(({ line }) => line._id === input.targetMainLineId) : undefined;
        if (targeted && !target) throw new ApiError(404, "NOT_FOUND", "This main line is no longer in the selected Sub-Basket.");
        if (!snapshot.summary.ownedMargins && target && target.line._id === snapshot.summary.source?.mainLineId) {
          return { updatedMainLineIds: [], summary: snapshot.summary };
        }
        const patch = (section: Row) => {
          if (section.applicability === "not_applicable") throw new ApiError(409, "SUB_BASKET_MARGINS_UNAVAILABLE", "The Mode section is marked not applicable. Review this main line before applying defaults.");
          const payload = withSubBasketMarginDefaults(knowledgeModeTierPayload(marginPayload(section)), input.mode, selected.ranges, { basketId, subBasketId }, { allowIncompleteMargins: targeted });
          if (!payload) throw new ApiError(409, "SUB_BASKET_MARGINS_UNAVAILABLE", subBasketMarginPatchUnavailableReason(marginPayload(section), selected.ranges, { basketId, subBasketId }));
          validateSectionPayloadOrThrow("advanced", payload);
          return payload;
        };
        if (targeted) {
          if (selected.mismatchCount === null) throw new ApiError(409, "SUB_BASKET_MARGINS_UNAVAILABLE", selected.unavailableReason ?? "The first main line has no valid default margins.");
          if (!target!.revision || !target!.section) throw new ApiError(409, "SUB_BASKET_MARGINS_UNAVAILABLE", "The saved Mode section could not be resolved. Open this main line and save its Mode settings.");
          if (isDeepStrictEqual(patch(target!.section), knowledgeModeTierPayload(marginPayload(target!.section)))) return { updatedMainLineIds: [], summary: snapshot.summary };
        } else {
          if (selected.mismatchCount === 0 && !selected.unavailableReason) return { updatedMainLineIds: [], summary: snapshot.summary };
          if (!selected.canApply) throw new ApiError(409, "SUB_BASKET_MARGINS_UNAVAILABLE", selected.unavailableReason ?? "The first main line has no valid default margins.");
        }
        // The saved UOM displayed with the source prices belongs to the reviewed snapshot.
        if (snapshot.sourceUom) {
          const locked = await AiEstimatorKnowledgeUomModel.updateOne(
            { _id: snapshot.sourceUom._id, version: snapshot.sourceUom.version, status: snapshot.sourceUom.status },
            { $inc: { dependencyEpoch: 1 } }, { session, timestamps: false }
          ).exec();
          if (locked.matchedCount !== 1) versionConflict();
        }
        // Coordinate every reviewed line, including the source and currently matching
        // siblings, so concurrent changes cannot silently invalidate the full review.
        await fenceMarginLines(snapshot.lines, basketId, subBasketId, session);
        if (!snapshot.summary.ownedMargins) {
          const legacy = await readMarginMatrixSnapshot(basketId, subBasketId, session);
          await persistMarginBaseline(legacy, legacy.matrix.defaults, actor.id, now(), session);
        }
        const targetIds = new Set(targeted ? [input.targetMainLineId!] : selected.mismatches.map(({ mainLineId }) => mainLineId));
        const updatedMainLineIds: string[] = [];
        for (const entry of snapshot.lines) {
          const mainLineId = String(entry.line._id);
          if (!targetIds.has(mainLineId)) continue;
          if (!entry.line.draftRevisionId) {
            await createRevisionInSession(actor, mainLineId, { expectedVersion: requiredInteger(entry.line.version) }, session);
          }
          const line = asRow(await AiEstimatorKnowledgeMainLineModel.findById(mainLineId).session(session).lean().exec());
          if (!line) notFound();
          const revisionId = requiredString(line.draftRevisionId);
          const section = asRow(await AiEstimatorKnowledgeSectionModel.findOne({ mainLineId, revisionId, sectionKey: "advanced" }).session(session).lean().exec());
          if (!section) notFound();
          const payload = patch(section);
          await updateSectionInSession(actor, mainLineId, revisionId, "advanced", {
            expectedVersion: requiredInteger(section.version), expectedAggregateVersion: requiredInteger(line.version),
            applicability: section.applicability as KnowledgeSectionApplicability, payload
          }, session, { basketId, subBasketId, mode: input.mode, ranges: selected.ranges,
            ...(snapshot.summary.ownedMargins ? { source: "sub_basket" }
              : { sourceMainLineId: snapshot.summary.source!.mainLineId, sourceRevisionId: snapshot.lines[0]!.revision!._id }) });
          await clearResolvedMarginEdits(entry, edit => {
            if (edit.tier !== "signature" || edit.mode !== input.mode) return true;
            const values = subBasketMarginRanges(payload, input.mode).filter(pair => edit.mode !== "in_house"
              || marginScopeKey({ ...edit, component: pair.component ?? { basketId, subBasketId } }) === marginScopeKey(edit));
            const defaults = selected.ranges.filter(pair => edit.mode !== "in_house"
              || marginScopeKey({ ...edit, component: pair.component ?? { basketId, subBasketId } }) === marginScopeKey(edit));
            return !defaults.length || !isDeepStrictEqual(values.map(({ key, minimumBps, maximumBps }) => [key, minimumBps, maximumBps]),
              defaults.map(({ key, minimumBps, maximumBps }) => [key, minimumBps, maximumBps]));
          }, session);
          updatedMainLineIds.push(mainLineId);
        }
        return { updatedMainLineIds, summary: (await readSubBasketMarginSnapshot(basketId, subBasketId, session)).summary };
      });
    },

    async listMainLines(actor, basketId, filters, pagination, procurement) {
      await (procurement ? aiEstimatorKnowledgeMaterialActorGuard : actorGuard).requireReadActor(actor);
      const filter: Row = { basketId };
      if (filters.subBasketId) filter.subBasketId = filters.subBasketId;
      if (filters.ungrouped) filter.subBasketId = null;
      if (!filters.includeArchived) filter.status = { $ne: "archived" };
      if (filters.search) {
        filter.$or = [
          { name: { $regex: escapeRegex(filters.search), $options: "i" } },
          { description: { $regex: escapeRegex(filters.search), $options: "i" } }
        ];
      }
      const [documents, total] = await Promise.all([
        AiEstimatorKnowledgeMainLineModel.find(filter)
          .sort({ displayOrder: 1, _id: 1 })
          .skip(pagination.offset)
          .limit(pagination.limit)
          .lean()
          .exec(),
        AiEstimatorKnowledgeMainLineModel.countDocuments(filter).exec()
      ]);
      return { items: documents.map(publicMainLine), total };
    },

    async createMainLine(actor, basketId, input) {
      if (input.itemType !== undefined && !["main_line", "temporary"].includes(input.itemType)) throw new ApiError(400, "VALIDATION_ERROR", "Select a valid item type.");
      const mainLineId = knowledgeId("main-line", uuid());
      await withItemCreationTransaction(async (session) => {
        const storedActor = await actorGuard.requireMutationActor(actor, session);
        await createKnowledgeHierarchyInSession({
          actorId: storedActor.id, basketId, input, mainLineId,
          occurredAt: now(), session, uuid, audit: dependencies.audit
        });
      });
      return getItemAfterMutation(actor, mainLineId, actorGuard);
    },

    async updateMainLine(actor, mainLineId, input) {
      await mongoose.connection.transaction(async (session) => {
        const storedActor = await actorGuard.requireMutationActor(actor, session);
        validateInlineItemMutationGuards(input);
        if ((input.draftItemGuard || input.draftSubBasketGuard)
          && input.name === undefined && input.description === undefined && input.displayOrder === undefined && input.estimationVisibility === undefined) {
          invalid("name", "Change at least one item field before saving.");
        }
        const current = asRow(
          await AiEstimatorKnowledgeMainLineModel.findById(mainLineId)
            .session(session)
            .lean()
            .exec()
        );
        if (!current || (!input.draftItemGuard && current.status === "archived")) notFound();
        if (requiredInteger(current.version) !== input.expectedVersion) versionConflict();
        assertDraftItemGuard(current, input.draftItemGuard);
        if (input.estimationVisibility !== undefined && !["internal", "external"].includes(input.estimationVisibility))
          invalid("estimationVisibility", "Choose Internal or External.");
        if (input.estimationVisibility === "external" && current.itemType === "temporary")
          invalid("estimationVisibility", "Temporary items cannot be made available to clients.");
        const occurredAt = now();
        const subBasketAdvance = await advanceDirectSubBasketAggregateForLine({
          line: current,
          guard: input.draftSubBasketGuard,
          actorId: storedActor.id,
          occurredAt,
          session
        });
        const set: Row = {
          updatedById: storedActor.id,
          updatedAt: occurredAt
        };
        if (input.name !== undefined) {
          set.name = input.name;
          set.nameNormalized = normalizeKnowledgeIdentity(input.name);
        }
        if (input.description !== undefined) set.description = input.description;
        if (input.estimationVisibility !== undefined) set.estimationVisibility = input.estimationVisibility;
        if (input.displayOrder !== undefined) {
          const basketId = requiredString(current.basketId);
          await observeExplicitAiEstimatorKnowledgeDisplayOrder({
            scope: createAiEstimatorKnowledgeMainLineDisplayOrderScope(basketId),
            resourceModel: AiEstimatorKnowledgeMainLineModel,
            resourceFilter: { basketId },
            session,
            displayOrder: input.displayOrder
          });
          set.displayOrder = input.displayOrder;
        }
        const updated = await AiEstimatorKnowledgeMainLineModel.findOneAndUpdate(
          { _id: mainLineId, version: input.expectedVersion, status: { $ne: "archived" } },
          { $set: set, $inc: { version: 1 } },
          { new: true, runValidators: true, session }
        ).lean().exec().catch(rethrowMainLineIdentityConflict);
        if (!updated) versionConflict();
        await dependencies.audit.appendInMongoTransaction({
          actorId: storedActor.id,
          action: "ai_estimator_knowledge_main_line_updated",
          entityType: "ai_estimator_knowledge_main_line",
          entityId: mainLineId,
          occurredAt: occurredAt.toISOString(),
          oldValues: {
            version: input.expectedVersion,
            ...(input.estimationVisibility === undefined ? {} : { estimationVisibility: current.estimationVisibility === "external" ? "external" : "internal" }),
            ...(String(current.name) === String(asRow(updated)!.name) ? {} : { name: String(current.name) }),
            ...(subBasketAdvance === null
              ? {}
              : {
                  subBasketId: subBasketAdvance.subBasketId,
                  subBasketVersion: subBasketAdvance.previousVersion
                }),
            ...(input.displayOrder === undefined
              ? {}
              : { displayOrder: requiredInteger(current.displayOrder) })
          },
          newValues: {
            version: input.expectedVersion + 1,
            ...(input.estimationVisibility === undefined ? {} : { estimationVisibility: input.estimationVisibility }),
            ...(String(current.name) === String(asRow(updated)!.name) ? {} : { name: String(asRow(updated)!.name) }),
            ...(subBasketAdvance === null
              ? {}
              : {
                  subBasketId: subBasketAdvance.subBasketId,
                  subBasketVersion: subBasketAdvance.version
                }),
            ...(input.displayOrder === undefined
              ? {}
              : { displayOrder: input.displayOrder })
          }
        }, session);
      });
      return getItemAfterMutation(actor, mainLineId, actorGuard);
    },

    async permanentlyDeleteMainLine(actor, mainLineId, input) {
      let deletedAt = "";
      await mongoose.connection.transaction(async (session) => {
        const storedActor = await actorGuard.requireMutationActor(actor, session);
        validateInlineItemMutationGuards(input);
        const current = asRow(
          await AiEstimatorKnowledgeMainLineModel.findById(mainLineId)
            .session(session)
            .lean()
            .exec()
        );
        if (!current) notFound();
        /*
         * Preserve the established main-workspace contract: active items must
         * be deactivated before deletion even when the caller holds a stale
         * item version. Guarded drawer mutations use the aggregate guard and
         * keep their stricter CAS/frozen ordering below.
         */
        if (!input.draftSubBasketGuard && !input.draftItemGuard && current.status === "active") {
          throw new ApiError(409, "ACTIVE_ITEM", "Deactivate the estimation item before deleting it.");
        }
        if (requiredInteger(current.version) !== input.expectedVersion) versionConflict();
        assertDraftItemGuard(current, input.draftItemGuard);
        const occurredAt = now();
        const subBasketAdvance = input.draftSubBasketGuard
          ? await advanceDirectSubBasketAggregateForLine({
              line: current,
              guard: input.draftSubBasketGuard,
              actorId: storedActor.id,
              occurredAt,
              session
            })
          : null;
        /*
         * An active Main Line is still resolving through the context service.
         * Deactivating first is what takes it out of circulation, so that stays
         * the gate; deletion only removes something already out of use.
         */
        if (current.status === "active") {
          throw new ApiError(409, "ACTIVE_ITEM", "Deactivate the estimation item before deleting it.");
        }
        const coordinatedSubBasket = subBasketAdvance ?? await advanceDirectSubBasketAggregateForLine({
          line: current,
          actorId: storedActor.id,
          occurredAt,
          session
        });

        const deleted = await AiEstimatorKnowledgeMainLineModel.deleteOne({
          _id: mainLineId,
          version: input.expectedVersion
        }).session(session).exec();
        if (deleted.deletedCount !== 1) versionConflict();

        const cascade = await cascadeDeleteMainLines([mainLineId], session);
        const strippedReferences = await stripReferencesToDeleted(
          { basketIds: new Set<string>(), mainLineIds: new Set([mainLineId]) },
          { mainLineId: { $ne: mainLineId } },
          session
        );

        deletedAt = occurredAt.toISOString();
        await dependencies.audit.appendInMongoTransaction({
          actorId: storedActor.id,
          action: "ai_estimator_knowledge_main_line_permanently_deleted",
          entityType: "ai_estimator_knowledge_main_line",
          entityId: mainLineId,
          occurredAt: deletedAt,
          oldValues: {
            basketId: String(current.basketId),
            subBasketId: current.subBasketId ?? null,
            name: String(current.name),
            status: String(current.status),
            version: input.expectedVersion,
            ...(coordinatedSubBasket === null
              ? {}
              : {
                  subBasketVersion: coordinatedSubBasket.previousVersion,
                  resultingSubBasketVersion: coordinatedSubBasket.version
                }),
            deletedRevisionCount: cascade.revisions,
            deletedSectionCount: cascade.sections,
            deletedPriceVersionCount: cascade.priceVersions,
            strippedReferenceCount: strippedReferences
          },
          reason: input.reason ?? null
        }, session);
      });
      return { mainLineId, deleted: true as const, deletedAt };
    },

    async listItems(actor, filters, pagination) {
      await actorGuard.requireReadActor(actor);
      const filter: Row = {};
      if (filters.basketId) filter.basketId = filters.basketId;
      if (filters.status) filter.status = filters.status;
      else filter.status = { $ne: "archived" };
      if (filters.search) {
        filter.$or = [
          { name: { $regex: escapeRegex(filters.search), $options: "i" } },
          { description: { $regex: escapeRegex(filters.search), $options: "i" } }
        ];
      }
      const hasJoinedFilters = Boolean(
        filters.priorityId || filters.modeId || filters.surfaceId || filters.uomId || filters.vendorId
      );
      if (hasJoinedFilters) {
        const documents = await AiEstimatorKnowledgeMainLineModel.find(filter)
          .sort({ displayOrder: 1, _id: 1 })
          .lean()
          .exec();
        const summaries = await buildItemSummaries(documents.map((document) => asRow(document)!));
        const filtered = summaries.filter((item) => itemMatches(item, filters));
        return {
          items: await attachTemporaryMainLineReferences(filtered.slice(pagination.offset, pagination.offset + pagination.limit)),
          total: filtered.length
        };
      }
      const [documents, total] = await Promise.all([
        AiEstimatorKnowledgeMainLineModel.find(filter)
          .sort({ displayOrder: 1, _id: 1 })
          .skip(pagination.offset)
          .limit(pagination.limit)
          .lean()
          .exec(),
        AiEstimatorKnowledgeMainLineModel.countDocuments(filter).exec()
      ]);
      return {
        items: await attachTemporaryMainLineReferences(await buildItemSummaries(documents.map((document) => asRow(document)!))),
        total
      };
    },

    async getItem(actor, mainLineId, procurement) {
      await (procurement ? aiEstimatorKnowledgeMaterialActorGuard : actorGuard).requireReadActor(actor);
      return loadItemDetail(mainLineId, procurement);
    },

    async history(actor, mainLineId, pagination) {
      await actorGuard.requireReadActor(actor);
      const [documents, total] = await Promise.all([
        AiEstimatorKnowledgeRevisionModel.find({ mainLineId })
          .sort({ revisionNumber: -1, _id: 1 })
          .skip(pagination.offset)
          .limit(pagination.limit)
          .lean()
          .exec(),
        AiEstimatorKnowledgeRevisionModel.countDocuments({ mainLineId }).exec()
      ]);
      return { items: documents.map((document) => revisionDto(asRow(document)!)), total };
    },

    async createRevision(actor, mainLineId, input) {
      await mongoose.connection.transaction((session) => createRevisionInSession(actor, mainLineId, input, session));
      return getItemAfterMutation(actor, mainLineId, actorGuard);
    },

    async getSection(actor, mainLineId, revisionId, sectionKey, modeTier = "signature") {
      validateModeTierRequest(sectionKey, modeTier);
      await actorGuard.requireReadActor(actor);
      let section = asRow(
        await AiEstimatorKnowledgeSectionModel.findOne({ mainLineId, revisionId, sectionKey }).lean().exec()
      );
      if (!section && sectionKey === "design") {
        const revision = asRow(await AiEstimatorKnowledgeRevisionModel.findOne({ _id: revisionId, mainLineId }).lean().exec());
        const line = await AiEstimatorKnowledgeMainLineModel.exists({ _id: mainLineId });
        if (revision && line) section = virtualDesignSection(mainLineId, revisionId, revision);
      }
      if (!section) notFound();
      const projected = projectKnowledgeModeTierSection(section, modeTier);
      return sectionKey === "pricing" && modeTier === "signature"
        ? enrichPricingSectionDto(projected)
        : { ...sectionDto(projected), ...(modeTier !== "signature" ? { modeTier } : {}) };
    },

    async updateSection(actor, mainLineId, revisionId, sectionKey, input) {
      validateSectionPayloadOrThrow(sectionKey, input.payload);
      const mutation = await mongoose.connection.transaction((session) =>
        updateSectionInSession(actor, mainLineId, revisionId, sectionKey, input, session));
      const modeTier = input.modeTier ?? "signature";
      const projected = projectKnowledgeModeTierSection(mutation.section, modeTier);
      const section = sectionKey === "pricing" && modeTier === "signature"
        ? await enrichPricingSectionDto(projected)
        : { ...sectionDto(projected), ...(modeTier !== "signature" ? { modeTier } : {}) };
      return { ...section, aggregateVersion: mutation.aggregateVersion };
    },

    async initializeTierDescriptions(actor, mainLineId, revisionId, input) {
      for (const key of ["expectedVersion", "expectedAggregateVersion"] as const) {
        if (!Number.isSafeInteger(input[key]) || input[key] < 1) invalid(key, "Expected a positive integer version.");
      }
      return mongoose.connection.transaction(async session => {
        const storedActor = await actorGuard.requireMutationActor(actor, session);
        const line = asRow(await AiEstimatorKnowledgeMainLineModel.findById(mainLineId).session(session).lean().exec());
        const revision = asRow(await AiEstimatorKnowledgeRevisionModel.findOne({ _id: revisionId, mainLineId }).session(session).lean().exec());
        const section = asRow(await AiEstimatorKnowledgeSectionModel.findOne({ mainLineId, revisionId, sectionKey: "advanced" }).session(session).lean().exec());
        const overview = asRow(await AiEstimatorKnowledgeSectionModel.findOne({ mainLineId, revisionId, sectionKey: "overview" }).session(session).lean().exec());
        if (!line || !revision || !section || !overview) notFound();
        if (revision.status !== "draft" || line.draftRevisionId !== revisionId || line.status === "archived") immutableHistory();
        if (requiredInteger(section.version) !== input.expectedVersion || requiredInteger(line.version) !== input.expectedAggregateVersion) versionConflict();
        const previousRootPayload = payloadFor(section);
        const copied = initializeSavedTierDescriptions({ payload: previousRootPayload,
          rootApplicability: section.applicability as KnowledgeSectionApplicability, overviewPayload: payloadFor(overview) });
        if (!copied.sourceTier) return { mainLineId, revisionId, version: input.expectedVersion,
          aggregateVersion: input.expectedAggregateVersion, sourceTier: null, copiedTiers: [] };
        validatePreservedModeNamespaces("advanced", copied.payload, previousRootPayload, copied.sourceTier);
        const mutation = await persistSectionInSession({ actorId: storedActor.id, mainLineId, revisionId,
          sectionKey: "advanced", section, previousRootPayload, storedPayload: copied.payload,
          rootApplicability: copied.rootApplicability, expectedVersion: input.expectedVersion,
          expectedAggregateVersion: input.expectedAggregateVersion, modeTier: copied.sourceTier, occurredAt: now(),
          auditDetails: { modeTier: copied.sourceTier, sourceTier: copied.sourceTier, initialization: true,
            applicability: "configured", copiedDescriptionTiers: copied.copiedTiers }
        }, session);
        return { mainLineId, revisionId, version: requiredInteger(mutation.section.version),
          aggregateVersion: mutation.aggregateVersion, sourceTier: copied.sourceTier, copiedTiers: copied.copiedTiers };
      });
    },

    async activate(actor, mainLineId, revisionId, input) {
      await mongoose.connection.transaction(async (session) => {
        const storedActor = await actorGuard.requireMutationActor(actor, session);
        await activateKnowledgeRevisionInSession({
          actorId: storedActor.id, mainLineId, revisionId, expectedVersion: input.expectedVersion,
          occurredAt: now, session, audit: dependencies.audit
        });
      });
      return getItemAfterMutation(actor, mainLineId, actorGuard);
    },

    async deactivate(actor, mainLineId, input) {
      await mongoose.connection.transaction(async (session) => {
        const storedActor = await actorGuard.requireMutationActor(actor, session);
        const line = asRow(
          await AiEstimatorKnowledgeMainLineModel.findById(mainLineId)
            .session(session)
            .lean()
            .exec()
        );
        if (!line || requiredInteger(line.version) !== input.expectedVersion || line.status !== "active") {
          versionConflict();
        }
        const occurredAt = now();
        await advanceDirectSubBasketAggregateForLine({
          line,
          actorId: storedActor.id,
          occurredAt,
          session
        });
        const updated = await AiEstimatorKnowledgeMainLineModel.findOneAndUpdate(
          { _id: mainLineId, version: input.expectedVersion, status: "active" },
          {
            $set: {
              status: "inactive",
              deactivatedAt: occurredAt,
              deactivatedById: storedActor.id,
              updatedById: storedActor.id,
              updatedAt: occurredAt
            },
            $inc: { version: 1 }
          },
          { new: true, runValidators: true, session }
        ).lean().exec();
        if (!updated) versionConflict();
        await dependencies.audit.appendInMongoTransaction({
          actorId: storedActor.id,
          action: "ai_estimator_knowledge_main_line_deactivated",
          entityType: "ai_estimator_knowledge_main_line",
          entityId: mainLineId,
          occurredAt: occurredAt.toISOString(),
          oldValues: { status: "active", version: input.expectedVersion },
          newValues: { status: "inactive", version: input.expectedVersion + 1 },
          reason: input.reason ?? null
        }, session);
      });
      return getItemAfterMutation(actor, mainLineId, actorGuard);
    },

    async duplicate(actor, mainLineId, input) {
      const duplicateId = knowledgeId("main-line", uuid());
      await mongoose.connection.transaction(async (session) => {
        const storedActor = await actorGuard.requireMutationActor(actor, session);
        const source = asRow(
          await AiEstimatorKnowledgeMainLineModel.findById(mainLineId)
            .session(session).lean().exec()
        );
        if (!source || source.status === "archived") notFound();
        if (requiredInteger(source.version) !== input.expectedVersion) versionConflict();
        const sourceRevisionId = optionalString(source.draftRevisionId) ?? optionalString(source.activeRevisionId);
        if (!sourceRevisionId) unresolved("Source item has no revision to duplicate.");
        const sourceRevision = asRow(
          await AiEstimatorKnowledgeRevisionModel.findOne({ _id: sourceRevisionId, mainLineId })
            .session(session).lean().exec()
        );
        if (!sourceRevision) notFound();
        const sourceSectionDocuments = await AiEstimatorKnowledgeSectionModel.find({
          mainLineId,
          revisionId: sourceRevisionId
        }).session(session).lean().exec();
        // Duplication creates independent content and never inherits repair permissions.
        validateSectionPayloadOrThrow("advanced", payloadFor(
          asRow(sourceSectionDocuments.find((row) => row.sectionKey === "advanced"))
        ));
        const sourcePriceDocuments = await AiEstimatorKnowledgePriceVersionModel.find({
          mainLineId,
          revisionId: sourceRevisionId
        }).sort({ priceEntryId: 1, versionNumber: 1, _id: 1 })
          .session(session).lean().exec();
        const occurredAt = now();
        const revisionId = knowledgeId("revision", uuid());
        const duplicateName = input.name?.trim() || `${requiredString(source.name)} Copy`;
        const basketId = requiredString(source.basketId);
        await coordinateMainLineBasketDependency(basketId, session);
        await advanceDirectSubBasketAggregateForLine({
          line: source,
          actorId: storedActor.id,
          occurredAt,
          session
        });
        const displayOrder = await allocateAiEstimatorKnowledgeDisplayOrder({
          scope: createAiEstimatorKnowledgeMainLineDisplayOrderScope(basketId),
          resourceModel: AiEstimatorKnowledgeMainLineModel,
          resourceFilter: { basketId },
          session
        });
        const priceReferences = await cloneRevisionPrices({
          sourcePrices: sourcePriceDocuments.map((row) => asRow(row)!),
          targetMainLineId: duplicateId,
          targetRevisionId: revisionId,
          actorId: storedActor.id,
          occurredAt,
          session,
          uuid,
          audit: dependencies.audit,
          reviewRequired: true,
          remapPriceEntryIds: true
        });
        const remappedPayloads = copyRevisionSections(
          sourceSectionDocuments.map((row) => asRow(row)!),
          priceReferences,
          uuid,
          true,
          source.itemType === "temporary"
        );
        await coordinateCopiedBasketReferences(remappedPayloads, session);
        await coordinateCopiedPriorityReferences(remappedPayloads, session);
        await coordinateCopiedSurfaceReferences(remappedPayloads, session, true);
        await coordinateCopiedSlabRateUomReferences(remappedPayloads, session);
        const copiedSlabRateIssues = await slabRateRevisionIssues(
          remappedPayloads,
          session
        );
        if (copiedSlabRateIssues.length > 0) {
          invalidRevisionSectionRules(copiedSlabRateIssues);
        }
        const completeness = sourceRevision.category === "material" ? materialCompleteness(sourceRevision.material as KnowledgeRevision["material"], sourceRevision.materialItems as KnowledgeRevision["materialItems"]) : completenessForRows(duplicateId, remappedPayloads);
        await AiEstimatorKnowledgeMainLineModel.create([{
          _id: duplicateId,
          basketId,
          subBasketId: source.subBasketId ?? null,
          pendingMarginEdits: [],
          itemType: source.itemType ?? "main_line",
          estimationVisibility: "internal",
          name: duplicateName,
          nameNormalized: normalizeKnowledgeIdentity(duplicateName),
          description: source.description ?? null,
          displayOrder,
          status: "draft",
          activeRevisionId: null,
          draftRevisionId: revisionId,
          version: 1,
          createdById: storedActor.id,
          updatedById: storedActor.id,
          createdAt: occurredAt,
          updatedAt: occurredAt
        }], { session });
        await AiEstimatorKnowledgeRevisionModel.create([{
          _id: revisionId,
          mainLineId: duplicateId,
          revisionNumber: 1,
          status: "draft",
          sourceRevisionId,
          contentDigest: null,
          category: sourceRevision.category ?? "work",
          material: sourceRevision.material ?? null,
          ...(sourceRevision.materialItems !== undefined ? { materialItems: sourceRevision.materialItems } : {}),
          completeness,
          version: 1,
          createdById: storedActor.id,
          updatedById: storedActor.id,
          createdAt: occurredAt,
          updatedAt: occurredAt
        }], { session });
        await AiEstimatorKnowledgeSectionModel.insertMany(remappedPayloads.map((sourceSection) => ({
          _id: knowledgeId(`section-${sourceSection.sectionKey}`, uuid()),
          mainLineId: duplicateId,
          revisionId,
          sectionKey: sourceSection.sectionKey,
          applicability: sourceSection.applicability,
          payload: sourceSection.payload,
          version: 1,
          createdById: storedActor.id,
          updatedById: storedActor.id,
          createdAt: occurredAt,
          updatedAt: occurredAt
        })), { session });
        await dependencies.audit.appendInMongoTransaction({
          actorId: storedActor.id,
          action: "ai_estimator_knowledge_main_line_duplicated",
          entityType: "ai_estimator_knowledge_main_line",
          entityId: duplicateId,
          occurredAt: occurredAt.toISOString(),
          newValues: {
            sourceMainLineId: mainLineId,
            itemType: source.itemType ?? "main_line",
            subBasketId: source.subBasketId ?? null,
            sourceRevisionId,
            revisionId,
            basketId,
            displayOrder,
            version: 1
          }
        }, session);
      });
      return getItemAfterMutation(actor, duplicateId, actorGuard);
    }
  };
}

/** Canonical activation in a caller-owned transaction. The caller must authorize
 * the actor in this session. A pending graph contains only newly created lines
 * in the same transaction, each of which the caller must activate before commit. */
export async function activateKnowledgeRevisionInSession(options: {
  actorId: string; mainLineId: string; revisionId: string; expectedVersion: number;
  occurredAt: Date | Clock; session: ClientSession; audit: Pick<AuditService, "appendInMongoTransaction">;
  pendingGraph?: ReadonlyMap<string, Row[]>;
}): Promise<void> {
  const { actorId, mainLineId, revisionId, expectedVersion, session, audit } = options;
  const lineDocument = await AiEstimatorKnowledgeMainLineModel.findById(mainLineId)
    .session(session).lean().exec();
  const revisionDocument = await AiEstimatorKnowledgeRevisionModel.findOne({ _id: revisionId, mainLineId })
    .session(session).lean().exec();
  const sectionDocuments = await AiEstimatorKnowledgeSectionModel.find({ mainLineId, revisionId })
    .session(session).lean().exec();
  const line = asRow(lineDocument);
  const revision = asRow(revisionDocument);
  if (!line || !revision) notFound();
  if (requiredInteger(line.version) !== expectedVersion) versionConflict();
  if (line.draftRevisionId !== revisionId || revision.status !== "draft") immutableHistory();
  const rows = sectionDocuments.map((row) => asRow(row)!);
  const isMaterial = revision.category === "material";
  const material = revision.material as KnowledgeRevision["material"];
  const materialItems = revision.materialItems as KnowledgeRevision["materialItems"];
  for (const item of normalizedMaterialItems(material, materialItems)) {
    await validateMaterialReferences(item, mainLineId, session);
    await validateMaterialItemSpecification(item, item, session, true, mainLineId);
  }
  const hasWorkConfiguration = !isMaterial || expandKnowledgeModeTierRows(rows).some(row =>
    isKnowledgeModeSection(row.sectionKey) && row.applicability === "configured");
  if (hasWorkConfiguration) {
    await fenceDimensionUom(payloadFor(rows.find(row => row.sectionKey === "overview")), session);
    await validateRevisionRelationships(mainLineId, rows, session, undefined, options.pendingGraph);
  }
  const workCompleteness = hasWorkConfiguration ? completenessForRows(mainLineId, rows) : null;
  const completeness = isMaterial ? materialCompleteness(material, materialItems) : workCompleteness!;
  const blockers = [...new Set([
    ...completeness.blockers.map(finding => finding.code),
    ...(isMaterial ? workCompleteness?.blockers.map(finding => finding.code) ?? [] : []),
    ...(hasWorkConfiguration ? sectionGraphIssues(rows) : [])
  ])];
  if (blockers.length > 0) {
    throw new ApiError(422, "KNOWLEDGE_ACTIVATION_BLOCKED", "Required knowledge is incomplete or invalid.", {
      activation: blockers.join(",")
    });
  }
  const occurredAt = typeof options.occurredAt === "function" ? options.occurredAt() : options.occurredAt;
  await advanceDirectSubBasketAggregateForLine({
    line,
    actorId,
    occurredAt,
    session
  });
  const activeRevisionId = optionalString(line.activeRevisionId);
  if (activeRevisionId) {
    const superseded = await AiEstimatorKnowledgeRevisionModel.findOneAndUpdate(
      { _id: activeRevisionId, mainLineId, status: "active" },
      {
        $set: {
          status: "superseded",
          supersededAt: occurredAt,
          supersededById: actorId,
          updatedById: actorId,
          updatedAt: occurredAt
        },
        $inc: { version: 1 }
      },
      { new: true, runValidators: true, session }
    ).lean().exec();
    if (!superseded) versionConflict();
  }
  const digest = createKnowledgeRevisionDigest({
    mainLineId,
    revisionNumber: requiredInteger(revision.revisionNumber),
    sections: completenessInputs(rows),
    category: revision.category === "material" ? "material" : "work",
    material: revision.material as KnowledgeRevision["material"],
    materialItems: revision.materialItems as KnowledgeRevision["materialItems"]
  });
  const activated = await AiEstimatorKnowledgeRevisionModel.findOneAndUpdate(
    { _id: revisionId, mainLineId, status: "draft", version: revision.version },
    {
      $set: {
        status: "active",
        contentDigest: digest,
        completeness,
        activatedAt: occurredAt,
        activatedById: actorId,
        updatedById: actorId,
        updatedAt: occurredAt
      },
      $inc: { version: 1 }
    },
    { new: true, runValidators: true, session }
  ).lean().exec();
  if (!activated) versionConflict();
  const updatedLine = await AiEstimatorKnowledgeMainLineModel.findOneAndUpdate(
    { _id: mainLineId, version: expectedVersion, draftRevisionId: revisionId },
    {
      $set: {
        status: "active",
        activeRevisionId: revisionId,
        draftRevisionId: null,
        deactivatedAt: null,
        deactivatedById: null,
        updatedById: actorId,
        updatedAt: occurredAt
      },
      $inc: { version: 1 }
    },
    { new: true, runValidators: true, session }
  ).lean().exec();
  if (!updatedLine) versionConflict();
  await audit.appendInMongoTransaction({
    actorId,
    action: "ai_estimator_knowledge_revision_activated",
    entityType: "ai_estimator_knowledge_revision",
    entityId: revisionId,
    occurredAt: occurredAt.toISOString(),
    oldValues: { status: "draft", aggregateVersion: expectedVersion, priorActiveRevisionId: activeRevisionId ?? null },
    newValues: { status: "active", aggregateVersion: expectedVersion + 1, contentDigest: digest }
  }, session);
}

export async function materializePriceCommands(input: {
  mainLineId: string;
  revisionId: string;
  payload: Row;
  previousPayload: Row;
  actorId: string;
  occurredAt: Date;
  session: ClientSession;
  uuid: () => string;
  audit: Pick<AuditService, "appendInMongoTransaction">;
}): Promise<Row> {
  const compatiblePayload = preserveTypedSpecificationCompatibility(
    input.previousPayload,
    input.payload
  );
  const commands = Array.isArray(compatiblePayload.priceEntries)
    ? compatiblePayload.priceEntries
    : [];
  const references: Row[] = [];
  const specifications = Array.isArray(compatiblePayload.specifications)
    ? compatiblePayload.specifications.map(asRow).filter((row): row is Row => Boolean(row))
    : [];
  const specificationIds = new Set(
    specifications
      .map((specification) => optionalString(specification.id) ?? optionalString(specification._id))
      .filter((id): id is string => Boolean(id))
  );
  const previousSpecificationIds = new Set(
    (Array.isArray(input.previousPayload.specifications)
      ? input.previousPayload.specifications
      : [])
      .map((specification) => {
        const row = asRow(specification);
        return optionalString(row?.id) ?? optionalString(row?._id);
      })
      .filter((id): id is string => Boolean(id))
  );
  const removedSpecificationIds = new Set(
    [...previousSpecificationIds].filter((id) => !specificationIds.has(id))
  );
  const previousPriceVersionIds = new Set(
    referencedPriceVersionIds(input.previousPayload)
  );
  const previousPriceReferences = new Map<string, string>();
  if (Array.isArray(input.previousPayload.priceEntries)) {
    for (const candidate of input.previousPayload.priceEntries) {
      const reference = asRow(candidate);
      if (reference?.operation !== "reference") continue;
      const priceVersionId = optionalString(reference.priceVersionId);
      const priceEntryId = optionalString(reference.priceEntryId);
      if (priceVersionId && priceEntryId) {
        previousPriceReferences.set(priceVersionId, priceEntryId);
      }
    }
  }
  const historicalSpecificationReferences = await AiEstimatorKnowledgePriceVersionModel.find({
    mainLineId: input.mainLineId,
    revisionId: input.revisionId,
    specificationId: { $ne: null }
  }).select({ specificationId: 1 }).session(input.session).lean().exec();
  if (historicalSpecificationReferences.some((reference) => {
    const specificationId = optionalString(asRow(reference)?.specificationId);
    return specificationId !== undefined && removedSpecificationIds.has(specificationId);
  })) {
    invalidSpecificationRemoval();
  }
  const quantityMarginSection = asRow(
    await AiEstimatorKnowledgeSectionModel.findOne({
      mainLineId: input.mainLineId,
      revisionId: input.revisionId,
      sectionKey: "quantity-margin"
    }).select({ payload: 1 }).session(input.session).lean().exec()
  );
  const slabSpecificationIds = new Set(
    structuredRows(payloadFor(quantityMarginSection).slabRates)
      .map((row) => optionalString(row.specificationId))
      .filter((id): id is string => Boolean(id))
  );
  if ([...removedSpecificationIds].some((id) => slabSpecificationIds.has(id))) {
    invalidSlabSpecificationRemoval();
  }
  const candidatePriceVersionIds = new Set<string>();
  for (const candidate of commands) {
    const command = asRow(candidate);
    if (command?.operation === "reference") {
      candidatePriceVersionIds.add(requiredString(command.priceVersionId));
    }
  }
  const containsPriceMutation = commands.some((candidate) => {
    const operation = asRow(candidate)?.operation;
    return operation === "set_budget" || operation === "append";
  });
  if (containsPriceMutation) {
    await assertResolvableRetainedPriceWindows({
      revisionId: input.revisionId,
      priceVersionIds: candidatePriceVersionIds,
      session: input.session
    });
  }
  const fixedGstPolicy = containsPriceMutation
    ? await requireFixedGstPolicy({
        actorId: input.actorId,
        occurredAt: input.occurredAt,
        session: input.session,
        audit: input.audit
      })
    : null;
  for (const [commandIndex, candidate] of commands.entries()) {
    const command = asRow(candidate);
    if (!command) continue;
    if (command.operation === "reference") {
      const priceEntryId = requiredString(command.priceEntryId);
      const priceVersionId = requiredString(command.priceVersionId);
      const referenced = asRow(await AiEstimatorKnowledgePriceVersionModel.findOne({
        _id: priceVersionId,
        mainLineId: input.mainLineId,
        revisionId: input.revisionId,
        priceEntryId
      }).select({ specificationId: 1 }).session(input.session).lean().exec());
      if (!referenced) {
        throw new ApiError(409, "KNOWLEDGE_REFERENCE_INVALID", "A referenced price version is unavailable for this revision.");
      }
      const referencedSpecificationId = optionalString(referenced.specificationId);
      if (
        referencedSpecificationId &&
        !specificationIds.has(referencedSpecificationId) &&
        !previousPriceVersionIds.has(priceVersionId)
      ) {
        invalidSpecificationRemoval();
      }
      references.push({ operation: "reference", priceEntryId, priceVersionId });
      continue;
    }
    if (command.operation !== "set_budget" && command.operation !== "append") continue;

    const isBudgetCommand = command.operation === "set_budget";
    if (!isBudgetCommand) {
      assertCompatibilityAppendUsesFixedGst(command, commandIndex);
    }
    if (!fixedGstPolicy) {
      fixedGstPolicyMismatch();
    }
    const sourcePriceVersionId = isBudgetCommand
      ? optionalString(command.sourcePriceVersionId)
      : undefined;
    let sourcePrice: Row | null = null;
    let priceEntryId: string;
    let specificationId: string | null;
    let modeId: string | null;
    if (isBudgetCommand && sourcePriceVersionId) {
      const retainedPriceEntryId = previousPriceReferences.get(sourcePriceVersionId);
      if (!retainedPriceEntryId) {
        invalidBudgetSource(commandIndex);
      }
      sourcePrice = asRow(await AiEstimatorKnowledgePriceVersionModel.findOne({
        _id: sourcePriceVersionId,
        mainLineId: input.mainLineId,
        revisionId: input.revisionId,
        priceEntryId: retainedPriceEntryId
      }).session(input.session).lean().exec());
      if (!sourcePrice) {
        invalidBudgetSource(commandIndex);
      }
      priceEntryId = requiredString(sourcePrice.priceEntryId);
      specificationId = null;
      modeId = optionalString(sourcePrice.modeId) ?? null;
    } else if (isBudgetCommand) {
      priceEntryId = knowledgeId("price-entry", input.uuid());
      specificationId = null;
      modeId = null;
    } else {
      priceEntryId = requiredString(command.priceEntryId);
      specificationId = optionalString(command.specificationId) ?? null;
      modeId = optionalString(command.modeId) ?? null;
    }

    const vendorId = requiredString(command.vendorId);
    const uomId = requiredString(command.uomId);
    const taxRuleId = AI_ESTIMATOR_KNOWLEDGE_FIXED_GST_POLICY.rule.id;
    if (specificationId !== null) {
      throw new ApiError(
        409,
        "KNOWLEDGE_REFERENCE_INVALID",
        "New prices cannot be scoped to a descriptive Specification.",
        {
          [`payload.priceEntries.${commandIndex}.specificationId`]:
            "Set specificationId to null when appending a new price version."
        }
      );
    }
    const vendor = await AiEstimatorKnowledgeVendorModel.findOneAndUpdate(
      { _id: vendorId, status: "active" },
      { $inc: { dependencyEpoch: 1 } },
      {
        returnDocument: "after",
        runValidators: true,
        session: input.session,
        timestamps: false
      }
    ).lean().exec();
    const uom = await AiEstimatorKnowledgeUomModel.findOneAndUpdate(
      { _id: uomId, status: "active" },
      { $inc: { dependencyEpoch: 1 } },
      {
        returnDocument: "after",
        runValidators: true,
        session: input.session,
        timestamps: false
      }
    ).lean().exec();
    const mode = modeId
      ? await AiEstimatorKnowledgeModeModel.findOneAndUpdate(
          { _id: modeId, status: "active" },
          { $inc: { dependencyEpoch: 1 } },
          {
            returnDocument: "after",
            runValidators: true,
            session: input.session,
            timestamps: false
          }
        ).lean().exec()
      : null;
    const vendorReady = !!vendor && (await vendorActivation(vendor, input.session)).effectiveStatus === "active";
    const effectiveFrom = validDate(command.effectiveFrom, "effectiveFrom");
    const effectiveTo = command.effectiveTo == null ? null : validDate(command.effectiveTo, "effectiveTo");
    if (effectiveTo && effectiveFrom >= effectiveTo) invalid("effectiveTo", "Effective end must be later than start.");
    if (isBudgetCommand && (!vendorReady || !uom || (modeId && !mode))) {
      invalidBudgetRelationships(commandIndex, {
        vendor: vendorReady,
        uom: Boolean(uom),
        legacyMode: !modeId || Boolean(mode)
      });
    }
    assertFixedGstCoverage(effectiveFrom, effectiveTo, commandIndex);
    const latest = await AiEstimatorKnowledgePriceVersionModel.findOne({
      revisionId: input.revisionId,
      priceEntryId
    }).sort({ versionNumber: -1, _id: 1 }).session(input.session).lean().exec();
    if (!vendorReady || !uom || (modeId && !mode)) {
      throw new ApiError(409, "KNOWLEDGE_REFERENCE_INVALID", "An active price reference is unavailable.");
    }
    const taxVersionId = AI_ESTIMATOR_KNOWLEDGE_FIXED_GST_POLICY.version.id;
    const treatment = AI_ESTIMATOR_KNOWLEDGE_FIXED_GST_POLICY.version.treatment;
    const scopeKey = createKnowledgePriceScopeKey({ vendorId, uomId, specificationId, modeId });
    const status = isBudgetCommand ? "active" : requiredString(command.status);
    if (status === "active") {
      const existingWindows = (await AiEstimatorKnowledgePriceVersionModel.find({
        _id: { $in: [...candidatePriceVersionIds] },
        revisionId: input.revisionId,
        uomId,
        modeId: modeId === null ? { $eq: null, $exists: true } : modeId,
        status: "active"
      }).session(input.session).lean().exec()).map((row) => asRow(row)!);
      if (findOverlappingEffectiveWindows([
        ...existingWindows.map((row) => ({
          id: requiredString(row._id),
          effectiveFrom: requiredDate(row.effectiveFrom),
          effectiveTo: optionalDate(row.effectiveTo)
        })),
        { id: priceEntryId, effectiveFrom, effectiveTo }
      ]).length > 0) {
        effectiveBudgetOverlap(`payload.priceEntries.${commandIndex}.effectiveFrom`);
      }
    }
    let amounts;
    try {
      amounts = deriveTaxAmounts({
        inputAmountPaise: requiredInteger(command.inputAmountPaise),
        rateBps: AI_ESTIMATOR_KNOWLEDGE_FIXED_GST_POLICY.version.rateBps,
        treatment
      });
    } catch (error) {
      if (error instanceof KnowledgeCalculationError) {
        invalid(
          isBudgetCommand
            ? `payload.priceEntries.${commandIndex}.inputAmountPaise`
            : "inputAmountPaise",
          error.message
        );
      }
      throw error;
    }
    const id = knowledgeId("price-version", input.uuid());
    const versionNumber = latest ? requiredInteger(asRow(latest)!.versionNumber) + 1 : 1;
    await AiEstimatorKnowledgePriceVersionModel.create([{
      _id: id,
      mainLineId: input.mainLineId,
      revisionId: input.revisionId,
      priceEntryId,
      scopeKey,
      versionNumber,
      vendorId,
      uomId,
      specificationId,
      modeId,
      taxRuleId,
      taxVersionId,
      treatment,
      inputAmountPaise: amounts.inputAmountPaise,
      baseAmountPaise: amounts.baseAmountPaise,
      taxAmountPaise: amounts.taxAmountPaise,
      totalAmountPaise: amounts.totalAmountPaise,
      effectiveFrom,
      effectiveTo,
      status,
      reviewRequired: false,
      version: 1,
      createdById: input.actorId,
      updatedById: input.actorId,
      createdAt: input.occurredAt,
      updatedAt: input.occurredAt
    }], { session: input.session });
    candidatePriceVersionIds.add(id);
    await input.audit.appendInMongoTransaction({
      actorId: input.actorId,
      action: "ai_estimator_knowledge_price_version_created",
      entityType: "ai_estimator_knowledge_price_version",
      entityId: id,
      occurredAt: input.occurredAt.toISOString(),
      newValues: {
        mainLineId: input.mainLineId,
        revisionId: input.revisionId,
        priceEntryId,
        versionNumber,
        taxRuleId,
        taxVersionId,
        treatment,
        inputAmountPaise: amounts.inputAmountPaise,
        baseAmountPaise: amounts.baseAmountPaise,
        taxAmountPaise: amounts.taxAmountPaise,
        totalAmountPaise: amounts.totalAmountPaise
      }
    }, input.session);
    references.push({ operation: "reference", priceEntryId, priceVersionId: id });
  }
  return { ...compatiblePayload, priceEntries: references };
}

/** Reuses Configuration creation inside a caller-owned transaction. The caller
 * must authorize the actor in this session before invoking this helper. Omitting
 * a Main Line creates/resolves only the Sub Basket; no activation occurs here.
 */
export async function createKnowledgeHierarchyInSession(options: {
  readonly actorId: string;
  readonly basketId: string;
  readonly input: Omit<KnowledgeMainLineInput, "name"> & { readonly name?: string };
  readonly mainLineId: string | null;
  readonly occurredAt: Date;
  readonly session: ClientSession;
  readonly uuid: () => string;
  readonly audit: Pick<AuditService, "appendInMongoTransaction">;
  readonly sourceRequestId?: string;
  /** Proposal publication must create its reviewed child, never reuse an existing identity. */
  readonly requireNewSubBasket?: boolean;
  readonly newSubBasketId?: string;
  readonly newSubBasketDescription?: string | null;
}): Promise<{ readonly subBasketId: string | null; readonly mainLineId: string | null }> {
  const { actorId, basketId, input, mainLineId, occurredAt, session, uuid, audit } = options;
  if ((mainLineId === null) !== (input.name === undefined)) {
    throw new Error("Main Line creation requires both its ID and name.");
  }
  const sourceContext = options.sourceRequestId ? { sourceRequestId: options.sourceRequestId } : {};
  await coordinateMainLineBasketDependency(basketId, session);
  let subBasketId = input.subBasketId ?? null;
  let createdSubBasketOrder: number | null = null;
  if (input.subBasketId !== undefined && input.subBasketName !== undefined) {
    throw new ApiError(400, "VALIDATION_ERROR", "Provide either a Sub Basket name or ID, not both.");
  }
  const activeParent = await AiEstimatorKnowledgeBasketModel.exists({ _id: basketId, status: "active" }).session(session);
  if (!activeParent) throw new ApiError(400, "VALIDATION_ERROR", "Select an active Main Basket.", { basketId: "Select an active Main Basket." });
  if (input.subBasketName !== undefined) {
    const subBasketName = typeof input.subBasketName === "string"
      ? input.subBasketName.normalize("NFKC").trim().replace(/\s+/gu, " ") : "";
    if (!subBasketName || subBasketName.length > AI_ESTIMATOR_KNOWLEDGE_MAX_SHORT_TEXT) {
      throw new ApiError(400, "VALIDATION_ERROR", "Enter a Sub Basket name of up to 240 characters.", { subBasketName: "Enter a valid Sub Basket name." });
    }
    const nameNormalized = normalizeKnowledgeIdentity(subBasketName);
    // The parent dependency write above serializes name resolution with
    // other child creates and parent deletion in this same transaction.
    const existing = await AiEstimatorKnowledgeSubBasketModel.findOne({ basketId, nameNormalized }).session(session).lean().exec();
    if (existing && options.requireNewSubBasket) throw new ApiError(409, "DUPLICATE_IDENTITY", "A Sub-Basket with this name already exists under the selected Main Basket.");
    if (existing) subBasketId = String(existing._id);
    else {
      subBasketId = options.newSubBasketId ?? knowledgeId("sub-basket", uuid());
      createdSubBasketOrder = await allocateAiEstimatorKnowledgeDisplayOrder({
        scope: `sub-baskets:${basketId}`, resourceModel: AiEstimatorKnowledgeSubBasketModel,
        resourceFilter: { basketId }, session
      });
      await AiEstimatorKnowledgeSubBasketModel.create([{
        _id: subBasketId, basketId, name: subBasketName, nameNormalized,
        description: options.newSubBasketDescription ?? null,
        displayOrder: createdSubBasketOrder, version: 1,
        createdById: actorId, updatedById: actorId,
        createdAt: occurredAt, updatedAt: occurredAt
      }], { session });
    }
  } else if (subBasketId !== null) {
    const child = await AiEstimatorKnowledgeSubBasketModel.exists({ _id: subBasketId, basketId }).session(session);
    if (!child) throw new ApiError(400, "VALIDATION_ERROR", "Select a Sub Basket belonging to the active Main Basket.", { subBasketId: "Sub Basket is unavailable for this Main Basket." });
  }
  let revisionId: string | null = null;
  let displayOrder: number | null = null;
  if (mainLineId !== null && input.name !== undefined) {
    if (subBasketId !== null) {
      await advanceDirectSubBasketAggregate({
        subBasketId,
        basketId,
        actorId,
        occurredAt,
        session
      });
    }
    revisionId = knowledgeId("revision", uuid());
    const completeness = emptyCompleteness(mainLineId, input.itemType);
    const displayOrderTarget = {
      scope: createAiEstimatorKnowledgeMainLineDisplayOrderScope(basketId),
      resourceModel: AiEstimatorKnowledgeMainLineModel,
      resourceFilter: { basketId },
      session
    };
    displayOrder = input.displayOrder === undefined
      ? await allocateAiEstimatorKnowledgeDisplayOrder(displayOrderTarget)
      : input.displayOrder;
    if (input.displayOrder !== undefined) {
      await observeExplicitAiEstimatorKnowledgeDisplayOrder({
        ...displayOrderTarget,
        displayOrder: input.displayOrder
      });
    }
    await AiEstimatorKnowledgeMainLineModel.create(
      [{
        _id: mainLineId,
        basketId,
        subBasketId,
        pendingMarginEdits: [],
        itemType: input.itemType ?? "main_line",
        name: input.name,
        nameNormalized: normalizeKnowledgeIdentity(input.name),
        description: input.description ?? null,
        displayOrder,
        status: "draft",
        activeRevisionId: null,
        draftRevisionId: revisionId,
        version: 1,
        createdById: actorId,
        updatedById: actorId,
        createdAt: occurredAt,
        updatedAt: occurredAt
      }],
      { session }
    ).catch(rethrowMainLineIdentityConflict);
    await AiEstimatorKnowledgeRevisionModel.create(
      [{
        _id: revisionId,
        mainLineId,
        revisionNumber: 1,
        status: "draft",
        sourceRevisionId: null,
        contentDigest: null,
        completeness,
        version: 1,
        createdById: actorId,
        updatedById: actorId,
        createdAt: occurredAt,
        updatedAt: occurredAt
      }],
      { session }
    );
    await AiEstimatorKnowledgeSectionModel.insertMany(
      AI_ESTIMATOR_KNOWLEDGE_SECTION_KEYS.map((sectionKey) => ({
        _id: knowledgeId(`section-${sectionKey}`, uuid()),
        mainLineId,
        revisionId,
        sectionKey,
        applicability: input.itemType === "temporary" && !TEMPORARY_ITEM_SECTIONS.includes(sectionKey) ? "not_applicable" : "not_configured",
        payload: {},
        version: 1,
        createdById: actorId,
        updatedById: actorId,
        createdAt: occurredAt,
        updatedAt: occurredAt
      })),
      { session }
    );
  }
  if (createdSubBasketOrder !== null) {
    await audit.appendInMongoTransaction({
      actorId, action: "ai_estimator_knowledge_sub_basket_created",
      entityType: "ai_estimator_knowledge_sub_basket", entityId: subBasketId!,
      occurredAt: occurredAt.toISOString(),
      newValues: { basketId, displayOrder: createdSubBasketOrder, version: mainLineId === null ? 1 : 2, ...sourceContext }
    }, session);
  }
  if (mainLineId !== null) await audit.appendInMongoTransaction({
    actorId,
    action: "ai_estimator_knowledge_main_line_created",
    entityType: "ai_estimator_knowledge_main_line",
    entityId: mainLineId,
    occurredAt: occurredAt.toISOString(),
    newValues: { basketId, subBasketId, itemType: input.itemType ?? "main_line", revisionId, displayOrder, version: 1, ...sourceContext }
  }, session);
  return { subBasketId, mainLineId };
}

async function requireFixedGstPolicy(input: {
  actorId: string;
  occurredAt: Date;
  session: ClientSession;
  audit: Pick<AuditService, "appendInMongoTransaction">;
}): Promise<{
  rule: Row;
  version: Row;
}> {
  /* GST is a fixed 18% system policy, not something a Super Admin configures.
     A database that was never provisioned still has to price correctly, so the
     canonical rows are written on first use inside the caller's transaction. */
  await materializeFixedGstPolicy(input);
  const rule = asRow(await AiEstimatorKnowledgeTaxRuleModel.findOneAndUpdate(
    {
      _id: AI_ESTIMATOR_KNOWLEDGE_FIXED_GST_POLICY.rule.id,
      status: AI_ESTIMATOR_KNOWLEDGE_FIXED_GST_POLICY.rule.status
    },
    { $inc: { dependencyEpoch: 1 } },
    {
      returnDocument: "after",
      runValidators: true,
      session: input.session,
      timestamps: false
    }
  ).lean().exec());
  const version = asRow(await AiEstimatorKnowledgeTaxVersionModel.findById(
    AI_ESTIMATOR_KNOWLEDGE_FIXED_GST_POLICY.version.id
  ).session(input.session).lean().exec());
  if (!isExactFixedGstRule(rule) || !isExactFixedGstVersion(version)) {
    fixedGstPolicyMismatch();
  }
  return { rule: rule!, version: version! };
}

/**
 * Writes the canonical GST 18% rule and version when they are absent. Rows that
 * already exist are never rewritten: a stored tax policy backs money that was
 * already quoted, so drift is reported rather than silently corrected.
 */
async function materializeFixedGstPolicy(input: {
  actorId: string;
  occurredAt: Date;
  session: ClientSession;
  audit: Pick<AuditService, "appendInMongoTransaction">;
}): Promise<void> {
  const policy = AI_ESTIMATOR_KNOWLEDGE_FIXED_GST_POLICY;
  await materializeFixedGstRecord({
    ...input,
    model: AiEstimatorKnowledgeTaxRuleModel as unknown as FixedGstRecordModel,
    id: policy.rule.id,
    document: () => fixedGstRuleDocument(input.occurredAt),
    action: "ai_estimator_knowledge_master_created",
    entityType: "ai_estimator_knowledge_tax"
  });
  await materializeFixedGstRecord({
    ...input,
    model: AiEstimatorKnowledgeTaxVersionModel as unknown as FixedGstRecordModel,
    id: policy.version.id,
    document: () => fixedGstVersionDocument(input.occurredAt),
    action: "ai_estimator_knowledge_tax_version_created",
    entityType: "ai_estimator_knowledge_tax_version"
  });
}

async function materializeFixedGstRecord(input: {
  actorId: string;
  occurredAt: Date;
  session: ClientSession;
  audit: Pick<AuditService, "appendInMongoTransaction">;
  model: FixedGstRecordModel;
  id: string;
  document: () => Record<string, unknown>;
  action: AuditAction;
  entityType: string;
}): Promise<void> {
  const existing = await input.model.findById(input.id)
    .session(input.session).lean().exec();
  if (existing) return;
  const document = input.document();
  try {
    await input.model.create([document], { session: input.session });
  } catch (error) {
    /* A concurrent save in another transaction may have inserted the same
       canonical row first, which is the outcome this wanted anyway. */
    if (isDuplicateKeyError(error)) return;
    throw error;
  }
  await input.audit.appendInMongoTransaction({
    actorId: input.actorId,
    action: input.action,
    entityType: input.entityType,
    entityId: input.id,
    occurredAt: input.occurredAt.toISOString(),
    newValues: {
      fixedGstPolicyId: input.id,
      rateBps: AI_ESTIMATOR_KNOWLEDGE_FIXED_GST_POLICY.version.rateBps,
      materializedOnDemand: true
    },
    reason: "Apply the fixed GST 18% policy to a Draft budget."
  }, input.session);
}

/** The narrow slice of a Mongoose model this needs, so both tax models fit. */
interface FixedGstRecordModel {
  findById(id: string): {
    session(session: ClientSession): {
      lean(): { exec(): Promise<unknown> };
    };
  };
  create(documents: readonly unknown[], options: { session: ClientSession }): Promise<unknown>;
}

function isDuplicateKeyError(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error &&
    (error as { code?: unknown }).code === 11000;
}

function assertCompatibilityAppendUsesFixedGst(command: Row, commandIndex: number): void {
  const policy = AI_ESTIMATOR_KNOWLEDGE_FIXED_GST_POLICY;
  if (
    command.taxRuleId !== policy.rule.id ||
    command.taxVersionId !== policy.version.id ||
    command.treatment !== policy.version.treatment
  ) {
    const message = "Compatibility price appends must use the system GST 18% policy.";
    throw new ApiError(409, "KNOWLEDGE_TAX_MISMATCH", message, {
      [`payload.priceEntries.${commandIndex}`]: message
    });
  }
}

function assertFixedGstCoverage(
  effectiveFrom: Date,
  effectiveTo: Date | null,
  commandIndex: number
): void {
  const policyFrom = new Date(AI_ESTIMATOR_KNOWLEDGE_FIXED_GST_POLICY.version.effectiveFrom);
  const policyTo = AI_ESTIMATOR_KNOWLEDGE_FIXED_GST_POLICY.version.effectiveTo;
  if (
    effectiveFrom < policyFrom ||
    (policyTo !== null && (effectiveTo === null || effectiveTo > new Date(policyTo)))
  ) {
    fixedGstOutsideCoverage(commandIndex);
  }
}

async function assertResolvableRetainedPriceWindows(input: {
  revisionId: string;
  priceVersionIds: ReadonlySet<string>;
  session: ClientSession;
}): Promise<void> {
  if (input.priceVersionIds.size < 2) return;
  const documents = await AiEstimatorKnowledgePriceVersionModel.find({
    _id: { $in: [...input.priceVersionIds] },
    revisionId: input.revisionId,
    status: "active"
  }).session(input.session).lean().exec();
  const groups = new Map<string, Row[]>();
  for (const document of documents) {
    const row = asRow(document)!;
    const key = JSON.stringify([
      requiredString(row.uomId),
      optionalString(row.modeId) ?? null
    ]);
    const group = groups.get(key) ?? [];
    group.push(row);
    groups.set(key, group);
  }
  for (const group of groups.values()) {
    const overlaps = findOverlappingEffectiveWindows(group.map((row) => ({
      id: requiredString(row._id),
      effectiveFrom: requiredDate(row.effectiveFrom),
      effectiveTo: optionalDate(row.effectiveTo)
    })));
    if (overlaps.length > 0) {
      effectiveBudgetOverlap("payload.priceEntries");
    }
  }
}

/** Preserve the existing historical Lisno exception only for an untouched namespace.
 * The edited tier and every tier during activation still use strict validation. */
function validatePreservedModeNamespaces(sectionKey: KnowledgeSectionKey, payload: Row, previous: Row, editedTier: KnowledgeModeConfigurationScope): void {
  if (sectionKey !== "advanced") return validateSectionPayloadOrThrow(sectionKey, payload);
  const issues = preservedModeNamespaceIssues(payload, previous, editedTier);
  if (issues.length) throw new ApiError(400, "VALIDATION_ERROR", "Request validation failed.", Object.fromEntries(issues.map(issue => [issue.path, issue.message])));
}

function validateModeTierRequest(sectionKey: KnowledgeSectionKey, value?: KnowledgeModeConfigurationScope, payload?: Row): KnowledgeModeConfigurationScope {
  const modeTier = value ?? "signature";
  if (!isKnowledgeModeConfigurationScope(modeTier) || (modeTier !== "signature" && !isKnowledgeModeSection(sectionKey))) invalid("modeTier", "Mode tiers are available only for advanced and pricing sections.");
  if (payload && Object.hasOwn(payload, "tierConfigurations")) invalid("payload.tierConfigurations", "Save one selected Mode tier at a time.");
  if (modeTier !== "signature" && Array.isArray(payload?.priceEntries) && payload.priceEntries.length) invalid("payload.priceEntries", "Legacy budget entries are available only in Signature.");
  return modeTier;
}

export function hasKnowledgeSectionContent(payload: unknown): boolean {
  return payload !== null &&
    typeof payload === "object" &&
    !Array.isArray(payload) &&
    Object.keys(payload as Record<string, unknown>).some(key => key !== "tierConfigurations");
}

function invalidBudgetSource(commandIndex: number): never {
  const message = "The saved budget is no longer available in this Draft. Reload Budgeting and try again.";
  throw new ApiError(
    409,
    "KNOWLEDGE_REFERENCE_INVALID",
    "A referenced budget is unavailable for this revision.",
    { [`payload.priceEntries.${commandIndex}.sourcePriceVersionId`]: message }
  );
}

function invalidBudgetRelationships(
  commandIndex: number,
  availability: {
    vendor: boolean;
    uom: boolean;
    legacyMode: boolean;
  }
): never {
  const path = `payload.priceEntries.${commandIndex}`;
  const fields: Record<string, string> = {};
  if (!availability.vendor) fields[`${path}.vendorId`] = "Select an active Vendor.";
  if (!availability.uom) fields[`${path}.uomId`] = "Select an active Unit of measure.";
  if (!availability.legacyMode) {
    fields[`${path}.sourcePriceVersionId`] =
      "This saved budget has an unavailable historical scope and cannot be updated.";
  }
  throw new ApiError(
    409,
    "KNOWLEDGE_REFERENCE_INVALID",
    "An active budget reference is unavailable.",
    fields
  );
}

/**
 * The stored GST rows exist but no longer match the system policy. Retrying
 * cannot help, so this never claims to be temporary.
 */
function fixedGstPolicyMismatch(): never {
  throw new ApiError(
    409,
    "FIXED_GST_POLICY_MISMATCH",
    "The stored GST policy does not match the system GST 18% policy.",
    undefined
  );
}

function fixedGstOutsideCoverage(commandIndex: number): never {
  const from = new Date(AI_ESTIMATOR_KNOWLEDGE_FIXED_GST_POLICY.version.effectiveFrom);
  const message = `GST 18% applies from ${formatPolicyDate(from)}. Choose a start date on or after that.`;
  throw new ApiError(
    422,
    "FIXED_GST_OUTSIDE_COVERAGE",
    message,
    { [`payload.priceEntries.${commandIndex}.effectiveFrom`]: message }
  );
}

function formatPolicyDate(value: Date): string {
  return value.toISOString().slice(0, 10);
}

function effectiveBudgetOverlap(path: string): never {
  const message = "Another budget for this unit already covers these dates.";
  throw new ApiError(
    409,
    "EFFECTIVE_WINDOW_OVERLAP",
    "Effective budget windows cannot overlap.",
    { [path]: message }
  );
}

function preserveTypedSpecificationCompatibility(
  previousPayload: Row,
  nextPayload: Row
): Row {
  if (!Array.isArray(nextPayload.specifications)) {
    return structuredClone(nextPayload);
  }
  const previousSpecifications = new Map<string, Row>();
  if (Array.isArray(previousPayload.specifications)) {
    for (const value of previousPayload.specifications) {
      const row = asRow(value);
      const id = optionalString(row?.id) ?? optionalString(row?._id);
      if (row && id) previousSpecifications.set(id, row);
    }
  }

  const issues: KnowledgeValidationIssue[] = [];
  const specifications = nextPayload.specifications.map((value, index) => {
    const next = asRow(value);
    if (!next) return structuredClone(value);
    const id = optionalString(next.id) ?? optionalString(next._id);
    const previous = id ? previousSpecifications.get(id) : undefined;
    const nextIsTyped = isTypedSpecification(next);
    const previousIsTyped = previous ? isTypedSpecification(previous) : false;
    const path = `payload.specifications.${index}`;

    if (nextIsTyped && !previousIsTyped) {
      issues.push(validationIssue(
        `${path}.type`,
        "TYPED_SPECIFICATION_COMPATIBILITY_ONLY",
        "Typed Specification fields are compatibility-only and cannot be introduced by a new write."
      ));
      return structuredClone(next);
    }
    if (nextIsTyped && previous && !typedSpecificationFieldsEqual(previous, next)) {
      for (const field of ["type", "options", "value"] as const) {
        if (!valuesEqual(previous[field], next[field])) {
          issues.push(validationIssue(
            `${path}.${field}`,
            "IMMUTABLE_TYPED_SPECIFICATION_FIELD",
            `Historical Specification ${field} is immutable.`
          ));
        }
      }
      return structuredClone(next);
    }
    if (!nextIsTyped && previousIsTyped && previous) {
      return {
        ...structuredClone(next),
        type: structuredClone(previous.type),
        options: structuredClone(previous.options),
        value: structuredClone(previous.value)
      };
    }
    return structuredClone(next);
  });

  if (issues.length > 0) invalidRevisionSectionRules(issues);
  return { ...structuredClone(nextPayload), specifications };
}

function isTypedSpecification(value: Row): boolean {
  return ["type", "options", "value"].some((field) => Object.hasOwn(value, field));
}

function typedSpecificationFieldsEqual(previous: Row, next: Row): boolean {
  return ["type", "options", "value"].every((field) =>
    valuesEqual(previous[field], next[field])
  );
}

function valuesEqual(left: unknown, right: unknown): boolean {
  return JSON.stringify(left) === JSON.stringify(right);
}

function preserveModeConfigurationCompatibility(
  previousPayload: Row,
  nextPayload: Row
): Row {
  if ((Object.hasOwn(previousPayload, "inHouseUsage") || Object.hasOwn(previousPayload, "inHousePresetComponentIds")) &&
      (!Object.hasOwn(nextPayload, "inHouseUsage") || !Object.hasOwn(nextPayload, "inHousePresetComponentIds"))) {
    throw new ApiError(409, "IN_HOUSE_POLICY_REQUIRED", "Refresh Configuration before saving. Keep the saved In-house use and included components explicit.");
  }
  const previousComponents = readInHouseComponents(previousPayload);
  const nextComponents = readInHouseComponents(nextPayload);
  if (previousComponents !== undefined && nextComponents === undefined) {
    throw new ApiError(409, "IN_HOUSE_COMPONENTS_REQUIRED", "Keep the component configuration explicit after conversion; remove individual components instead.");
  }
  if (previousComponents && nextComponents) {
    const previousById = new Map(previousComponents.map((component) => [component.id, component]));
    for (const component of nextComponents) {
      const previous = previousById.get(component.id);
      if (previous && (previous.basketId !== component.basketId || previous.subBasketId !== component.subBasketId)) {
        throw new ApiError(409, "IN_HOUSE_COMPONENT_IDENTITY_IMMUTABLE", "A saved component must keep its Main Basket and Sub Basket. Add a new component for another scope.");
      }
    }
  }
  if (!Array.isArray(nextPayload.modeConfigurations)) {
    return structuredClone(nextPayload);
  }

  const previousConfigurations = new Map<string, Row>();
  const occupiedExecutionSources = new Map<string, string>();
  for (const value of structuredRows(previousPayload.modeConfigurations)) {
    const id = optionalString(value.id) ?? optionalString(value._id);
    if (!id) continue;
    previousConfigurations.set(id, value);
    if (value.modeKind === "execution") {
      const source = optionalString(value.executionSource);
      if (source) occupiedExecutionSources.set(source, id);
    }
  }

  const issues: KnowledgeValidationIssue[] = [];
  const modeConfigurations = nextPayload.modeConfigurations.map((value, configurationIndex) => {
    const next = asRow(value);
    if (!next) return structuredClone(value);
    const configurationPath = `payload.modeConfigurations.${configurationIndex}`;
    const id = optionalString(next.id) ?? optionalString(next._id);
    const previous = id ? previousConfigurations.get(id) : undefined;

    enforceModeConfigurationIdentityCompatibility({
      previous,
      next,
      configurationPath,
      occupiedExecutionSources,
      issues
    });

    /* Component values are authored by the Super Admin, so a write owns them
       outright: it may add one, change one, or clear one by omitting the key. */
    const fields = Array.isArray(next.fields)
      ? next.fields.map((fieldValue) => {
          const nextField = asRow(fieldValue);
          return nextField ? structuredClone(nextField) : structuredClone(fieldValue);
        })
      : structuredClone(next.fields);
    const compatible = { ...structuredClone(next), fields };

    if (
      next.modeKind === "execution" &&
      !Object.hasOwn(next, "executionSource") &&
      previous &&
      previous.modeKind === "execution" &&
      !Object.hasOwn(previous, "executionSource") &&
      !isDeepStrictEqual(previous, compatible)
    ) {
      issues.push(validationIssue(
        configurationPath,
        "UNSCOPED_EXECUTION_RECOVERY_REQUIRED",
        "An unscoped historical Execution configuration must remain unchanged until it is assigned to an empty Execution source."
      ));
    }
    return compatible;
  });

  if (issues.length > 0) invalidRevisionSectionRules(issues);
  return { ...structuredClone(nextPayload), modeConfigurations };
}

function enforceModeConfigurationIdentityCompatibility(input: {
  previous: Row | undefined;
  next: Row;
  configurationPath: string;
  occupiedExecutionSources: ReadonlyMap<string, string>;
  issues: KnowledgeValidationIssue[];
}): void {
  const { previous, next, configurationPath, occupiedExecutionSources, issues } = input;
  const nextModeId = optionalString(next.modeId);
  if (nextModeId) {
    if (!previous || optionalString(previous.modeId) !== nextModeId) {
      issues.push(validationIssue(
        `${configurationPath}.modeId`,
        "LEGACY_MODE_ID_COMPATIBILITY_ONLY",
        "Reusable Mode IDs are compatibility-only and cannot be introduced or changed."
      ));
    }
    return;
  }

  if (next.modeKind === "execution" && !Object.hasOwn(next, "executionSource")) {
    if (
      !previous ||
      previous.modeKind !== "execution" ||
      Object.hasOwn(previous, "executionSource")
    ) {
      issues.push(validationIssue(
        `${configurationPath}.executionSource`,
        "EXECUTION_SOURCE_REQUIRED",
        "New Execution configurations must select Sub-Vendor or In-house."
      ));
    }
    return;
  }

  if (!previous) return;
  if (previous.modeKind !== next.modeKind || optionalString(previous.modeId)) {
    issues.push(validationIssue(
      `${configurationPath}.modeKind`,
      "IMMUTABLE_MODE_CONFIGURATION_IDENTITY",
      "A retained Mode configuration cannot change its Mode identity."
    ));
    return;
  }

  if (next.modeKind !== "execution") return;
  const nextSource = optionalString(next.executionSource);
  const previousSource = optionalString(previous.executionSource);
  if (previousSource && previousSource !== nextSource) {
    issues.push(validationIssue(
      `${configurationPath}.executionSource`,
      "IMMUTABLE_EXECUTION_SOURCE",
      "A source-scoped Execution configuration cannot move to another source."
    ));
    return;
  }
  if (!previousSource && nextSource) {
    const occupiedBy = occupiedExecutionSources.get(nextSource);
    const previousId = optionalString(previous.id) ?? optionalString(previous._id);
    if (occupiedBy && occupiedBy !== previousId) {
      issues.push(validationIssue(
        `${configurationPath}.executionSource`,
        "EXECUTION_SOURCE_OCCUPIED",
        "The selected Execution source already has a retained configuration."
      ));
    }
  }
}

async function loadItemDetail(mainLineId: string, includeArchived = false): Promise<AiEstimatorKnowledgeItemDetail> {
  const line = asRow(
    await AiEstimatorKnowledgeMainLineModel.findOne({
      _id: mainLineId,
      ...(includeArchived ? {} : { status: { $ne: "archived" } })
    }).lean().exec()
  );
  if (!line) notFound();
  const [summary] = await attachTemporaryMainLineReferences(await buildItemSummaries([line]));
  const [activeRevision, draftRevision] = await Promise.all([
    optionalString(line.activeRevisionId) ? loadRevision(requiredString(line.activeRevisionId)) : null,
    optionalString(line.draftRevisionId) ? loadRevision(requiredString(line.draftRevisionId)) : null
  ]);
  return {
    ...summary,
    activeRevision,
    draftRevision,
    blockers: summary!.completeness.blockers,
    warnings: summary!.completeness.warnings
  };
}

/** Read-only relationship projection. The proposal service must enforce its
 * scoped actor guard and remove fields outside its reference allowlist. */
export const loadKnowledgeItemDetailForProposalReference = loadItemDetail;

async function getItemAfterMutation(
  actor: PublicUser,
  mainLineId: string,
  guard: typeof aiEstimatorKnowledgeMaterialActorGuard,
  includeArchived = false
): Promise<AiEstimatorKnowledgeItemDetail> {
  await guard.requireReadActor(actor);
  return loadItemDetail(mainLineId, includeArchived);
}

/** Read current incoming rule references in a batch; names are presentation, never joins. */
async function attachTemporaryMainLineReferences(items: KnowledgeItemListItem[]): Promise<KnowledgeItemListItem[]> {
  const targets = new Map(items.filter((item) => item.itemType === "temporary").map((item) => [item.mainLineId, item]));
  if (!targets.size) return items;
  const references = new Map<string, KnowledgeTemporaryMainLineReference[]>([...targets.keys()].map((id) => [id, []]));
  const targetSubBasketIds = [...new Set([...targets.values()].flatMap((item) => item.subBasketId ? [item.subBasketId] : []))];
  const sections = (await AiEstimatorKnowledgeSectionModel.find({
    sectionKey: "recommendations", applicability: "configured",
    $or: [
      { "payload.budgetAlterations": { $elemMatch: { targetType: "temporary", targetMainLineId: { $in: [...targets.keys()] } } } },
      ...(targetSubBasketIds.length > 0 ? [{ "payload.budgetAlterations": { $elemMatch: {
        targetKind: "sub_basket", targetSubBasketId: { $in: targetSubBasketIds }
      } } }] : [])
    ]
  }).select({ mainLineId: 1, revisionId: 1, payload: 1 }).lean().exec()).map((section) => asRow(section)!);
  const sources = (await AiEstimatorKnowledgeMainLineModel.find({
    _id: { $in: [...new Set(sections.map((section) => section.mainLineId))] },
    itemType: { $ne: "temporary" }, status: { $ne: "archived" }
  }).select({ _id: 1, name: 1, basketId: 1, subBasketId: 1, status: 1, activeRevisionId: 1, draftRevisionId: 1 }).lean().exec()).map((line) => asRow(line)!);
  const [baskets, subBaskets] = await Promise.all([
    AiEstimatorKnowledgeBasketModel.find({ _id: { $in: [...new Set(sources.map((line) => line.basketId))] }, status: { $ne: "archived" } }).select({ _id: 1, name: 1 }).lean().exec(),
    AiEstimatorKnowledgeSubBasketModel.find({ _id: { $in: sources.flatMap((line) => line.subBasketId ? [line.subBasketId] : []) } }).select({ _id: 1, name: 1, basketId: 1 }).lean().exec()
  ]);
  const sourceById = new Map(sources.map((line) => [requiredString(line._id), line]));
  const basketById = new Map(baskets.map((basket) => [String(basket._id), basket]));
  const subBasketById = new Map(subBaskets.map((basket) => [String(basket._id), basket]));
  for (const section of sections) {
    const source = sourceById.get(requiredString(section.mainLineId));
    if (!source) continue;
    const revisionStatus = section.revisionId === source.draftRevisionId ? "draft" : section.revisionId === source.activeRevisionId ? "active" : null;
    const basket = basketById.get(requiredString(source.basketId));
    if (!revisionStatus || !basket) continue;
    const subBasket = subBasketById.get(optionalString(source.subBasketId) ?? "");
    const grouped = new Map<string, KnowledgeTemporaryMainLineReference["rules"]>();
    for (const rule of structuredRows(payloadFor(section).budgetAlterations)) {
      const normalizedTarget = normalizeKnowledgeBudgetAlterationTarget(rule);
      const matchingTargets = normalizedTarget?.targetKind === "sub_basket"
        ? [...targets.values()].filter((target) => target.basketId === rule.targetBasketId
          && target.subBasketId === rule.targetSubBasketId)
        : normalizedTarget?.targetKind === "main_line" && typeof normalizedTarget.targetId === "string"
          ? [targets.get(normalizedTarget.targetId)].filter((target): target is KnowledgeItemListItem => Boolean(target))
            .filter((target) => target.basketId === rule.targetBasketId
              && (target.subBasketId ?? null) === (rule.targetSubBasketId ?? null))
          : [];
      if (matchingTargets.length === 0
        || (normalizedTarget?.targetKind === "main_line" && rule.targetType !== "temporary")
        || !["added", "removed"].includes(String(rule.trigger)) || !["add", "remove"].includes(String(rule.action))
        || !["must", "can"].includes(String(rule.requirement)) || typeof rule.reason !== "string" || typeof rule.active !== "boolean") continue;
      for (const target of matchingTargets) {
        const rules = grouped.get(target.mainLineId) ?? [];
        rules.push({ id: requiredString(rule.id), trigger: rule.trigger as "added" | "removed", action: rule.action as "add" | "remove",
          requirement: rule.requirement as "must" | "can",
          ...(rule.targetKind === undefined ? {} : { targetKind: normalizedTarget!.targetKind }),
          reason: rule.reason, active: rule.active });
        grouped.set(target.mainLineId, rules);
      }
    }
    for (const [targetId, rules] of grouped) references.get(targetId)!.push({
      mainLineId: requiredString(source._id), mainLineName: requiredString(source.name),
      basketId: requiredString(source.basketId), basketName: String(basket.name),
      subBasketId: optionalString(source.subBasketId) ?? null,
      subBasketName: subBasket?.basketId === source.basketId ? String(subBasket.name) : null,
      status: source.status as KnowledgeItemListItem["status"],
      revisionId: requiredString(section.revisionId), revisionStatus, rules
    });
  }
  return items.map((item) => item.itemType === "temporary" ? { ...item,
    linkedMainLines: references.get(item.mainLineId)!.sort((left, right) => left.mainLineName.localeCompare(right.mainLineName)
      || left.mainLineId.localeCompare(right.mainLineId) || left.revisionStatus.localeCompare(right.revisionStatus))
  } : item);
}

async function buildItemSummaries(lines: Row[]): Promise<KnowledgeItemListItem[]> {
  if (!lines.length) return [];
  const baskets = (await AiEstimatorKnowledgeBasketModel.find({
    _id: { $in: [...new Set(lines.map((line) => requiredString(line.basketId)))] }
  }).lean().exec()).map((document) => asRow(document)!);
  const basketById = new Map(baskets.map((basket) => [requiredString(basket._id), basket]));
  const qualityByBasket = await readBasketQualityRevisions(baskets);
  return Promise.all(lines.map((line) => {
    const basketId = requiredString(line.basketId);
    const basket = basketById.get(basketId);
    if (!basket) unresolved("Knowledge Basket is unavailable.");
    return buildItemSummary(line, basket, qualityByBasket.get(basketId) ?? null);
  }));
}

async function buildItemSummary(
  line: Row,
  basket: Row,
  basketQuality: AiEstimatorKnowledgeBasketQualityRevision | null
): Promise<KnowledgeItemListItem> {
  const revisionId = optionalString(line.draftRevisionId) ?? optionalString(line.activeRevisionId);
  const [revisionDocument, overviewDocument, pricingDocument, subBasketDocument] = await Promise.all([
    revisionId ? AiEstimatorKnowledgeRevisionModel.findById(revisionId).lean().exec() : null,
    revisionId ? AiEstimatorKnowledgeSectionModel.findOne({ revisionId, sectionKey: "overview" }).lean().exec() : null,
    revisionId ? AiEstimatorKnowledgeSectionModel.findOne({ revisionId, sectionKey: "pricing" }).lean().exec() : null,
    line.subBasketId ? AiEstimatorKnowledgeSubBasketModel.findOne({ _id: line.subBasketId, basketId: line.basketId }).lean().exec() : null
  ]);
  const retainedPriceVersionIds = referencedPriceVersionIds(payloadFor(asRow(pricingDocument)));
  const priceDocuments = !revisionId || retainedPriceVersionIds.length === 0
    ? []
    : await AiEstimatorKnowledgePriceVersionModel.find({
        _id: { $in: retainedPriceVersionIds },
        revisionId
      }).select({ vendorId: 1 }).lean().exec();
  const revision = asRow(revisionDocument);
  const overview = payloadFor(asRow(overviewDocument));
  const completeness = revision ? revisionCompletenessDto(revision) : emptyCompleteness(requiredString(line._id), line.itemType === "temporary" ? "temporary" : "main_line");
  return {
    id: requiredString(line._id),
    basketId: requiredString(line.basketId),
    basketName: requiredString(basket.name),
    itemType: line.itemType === "temporary" ? "temporary" : "main_line",
    estimationVisibility: line.itemType !== "temporary" && line.estimationVisibility === "external" ? "external" : "internal",
    completionRequired: line.itemType === "temporary",
    subBasketId: optionalString(line.subBasketId) ?? null,
    subBasketName: subBasketDocument ? requiredString(asRow(subBasketDocument)!.name) : null,
    mainLineId: requiredString(line._id),
    mainLineName: requiredString(line.name),
    description: nullableString(line.description),
    status: requiredString(line.status) as KnowledgeItemListItem["status"],
    activeRevisionId: optionalString(line.activeRevisionId) ?? null,
    draftRevisionId: optionalString(line.draftRevisionId) ?? null,
    revisionNumber: revision ? requiredInteger(revision.revisionNumber) : null,
    uomId: optionalString(overview.uomId) ?? null,
    priorityId: optionalString(overview.priorityId) ?? null,
    modeIds: stringArray(overview.modeIds),
    surfaceIds: stringArray(overview.surfaceIds),
    vendorIds: revision?.category === "material" ? [] : [...new Set(priceDocuments.map((row) => optionalString(asRow(row)?.vendorId)).filter((id): id is string => Boolean(id)))],
    completeness: revision?.category === "material" ? completeness : effectiveBasketQualityCompleteness(completeness, basketQuality),
    allowedActions: allowedActions(requiredString(line.status), Boolean(line.draftRevisionId)),
    version: requiredInteger(line.version),
    createdById: requiredString(line.createdById),
    updatedById: requiredString(line.updatedById),
    createdAt: requiredDate(line.createdAt).toISOString(),
    updatedAt: requiredDate(line.updatedAt).toISOString()
  };
}

/** Presentation only: saved revisions and revision history keep their original completeness. */
function effectiveBasketQualityCompleteness(
  historical: KnowledgeCompletenessSummary,
  basketQuality: AiEstimatorKnowledgeBasketQualityRevision | null
): KnowledgeCompletenessSummary {
  const hasChecks = (basketQuality?.parameters.length ?? 0) > 0;
  const quality: KnowledgeCompletenessSummary["sections"][number] = {
    sectionKey: "quality", state: hasChecks ? "complete" : "not_configured",
    findings: hasChecks ? [] : [{ code: "SECTION_NOT_CONFIGURED", sectionKey: "quality",
      message: "quality is not configured.", blocking: false }]
  };
  const sections = historical.sections.map((section) => section.sectionKey === "quality" ? quality : section);
  if (!sections.some((section) => section.sectionKey === "quality")) sections.push(quality);
  const findings = sections.flatMap((section) => section.findings);
  return {
    percentage: countConfiguredKnowledgeWorkspaceTabs(sections).percentage,
    sections,
    blockers: findings.filter((finding) => finding.blocking),
    warnings: findings.filter((finding) => !finding.blocking)
  };
}

async function loadRevision(revisionId: string): Promise<KnowledgeRevision> {
  const revision = asRow(await AiEstimatorKnowledgeRevisionModel.findById(revisionId).lean().exec());
  if (!revision) notFound();
  return revisionDto(revision);
}

function revisionDto(row: Row): KnowledgeRevision {
  return {
    id: requiredString(row._id),
    mainLineId: requiredString(row.mainLineId),
    revisionNumber: requiredInteger(row.revisionNumber),
    status: requiredString(row.status) as KnowledgeRevision["status"],
    category: row.category === "material" ? "material" : "work",
    material: (row.material ?? null) as KnowledgeRevision["material"],
    materialItems: normalizedMaterialItems(row.material as KnowledgeRevision["material"], row.materialItems as KnowledgeRevision["materialItems"]),
    sourceRevisionId: optionalString(row.sourceRevisionId) ?? null,
    contentDigest: optionalString(row.contentDigest) ?? null,
    completeness: revisionCompletenessDto(row),
    version: requiredInteger(row.version),
    createdById: requiredString(row.createdById),
    updatedById: requiredString(row.updatedById),
    createdAt: requiredDate(row.createdAt).toISOString(),
    updatedAt: requiredDate(row.updatedAt).toISOString(),
    activatedAt: optionalDate(row.activatedAt)?.toISOString() ?? null,
    activatedById: optionalString(row.activatedById) ?? null,
    supersededAt: optionalDate(row.supersededAt)?.toISOString() ?? null,
    supersededById: optionalString(row.supersededById) ?? null
  };
}

function virtualDesignSection(mainLineId: string, revisionId: string, revision: Row): Row {
  return { ...revision, _id: `${revisionId}:design`, mainLineId, revisionId,
    sectionKey: "design", applicability: "not_configured", payload: {}, version: 1 };
}

async function coordinateNewDesignVendorReference(sectionKey: KnowledgeSectionKey, previous: Row, next: Row, session: ClientSession): Promise<void> {
  if (sectionKey !== "design") return;
  const rules = normalizeDesignRules(next);
  const before = normalizeDesignRules(previous);
  if (!rules.answers.vendorPreDiscussed || (before.answers.vendorPreDiscussed && rules.discussedVendorId === before.discussedVendorId)) return;
  const vendor = await AiEstimatorKnowledgeVendorModel.findOneAndUpdate(
    { _id: rules.discussedVendorId, status: "active" }, { $inc: { dependencyEpoch: 1 } },
    { session, new: true, timestamps: false }
  ).select({ _id: 1 }).lean().exec();
  if (!vendor) throw new ApiError(409, "DESIGN_VENDOR_UNAVAILABLE", "Select an active vendor for this discussion.");
}

function sectionDto(row: Row): KnowledgeSectionEnvelope<Row> {
  return {
    id: requiredString(row._id),
    mainLineId: requiredString(row.mainLineId),
    revisionId: requiredString(row.revisionId),
    sectionKey: requiredString(row.sectionKey) as KnowledgeSectionKey,
    applicability: requiredString(row.applicability) as KnowledgeSectionApplicability,
    payload: row.sectionKey === "design" ? normalizeDesignRules(payloadFor(row)) as unknown as Row : structuredClone(payloadFor(row)),
    version: requiredInteger(row.version),
    createdById: requiredString(row.createdById),
    updatedById: requiredString(row.updatedById),
    createdAt: requiredDate(row.createdAt).toISOString(),
    updatedAt: requiredDate(row.updatedAt).toISOString()
  };
}

async function enrichPricingSectionDto(row: Row): Promise<KnowledgeSectionEnvelope<Row>> {
  const dto = sectionDto(row);
  const priceVersionIds = referencedPriceVersionIds(dto.payload);
  const [documents, specificationReferenceDocuments, quantityMarginDocument] = await Promise.all([
    priceVersionIds.length === 0
      ? Promise.resolve([])
      : AiEstimatorKnowledgePriceVersionModel.find({
          _id: { $in: priceVersionIds },
          mainLineId: dto.mainLineId,
          revisionId: dto.revisionId
        }).lean().exec(),
    AiEstimatorKnowledgePriceVersionModel.find({
      mainLineId: dto.mainLineId,
      revisionId: dto.revisionId,
      specificationId: { $ne: null }
    }).select({ specificationId: 1 }).lean().exec(),
    AiEstimatorKnowledgeSectionModel.findOne({
      mainLineId: dto.mainLineId,
      revisionId: dto.revisionId,
      sectionKey: "quantity-margin"
    }).select({ payload: 1 }).lean().exec()
  ]);
  const byId = new Map(documents.map((document) => {
    const price = asRow(document)!;
    return [requiredString(price._id), publicPriceVersion(price)] as const;
  }));
  const priceEntries = Array.isArray(dto.payload.priceEntries)
    ? dto.payload.priceEntries.map((entry) => {
        const reference = asRow(entry);
        const priceVersionId = optionalString(reference?.priceVersionId);
        return reference && priceVersionId && byId.has(priceVersionId)
          ? { ...reference, priceVersion: byId.get(priceVersionId) }
          : entry;
      })
    : dto.payload.priceEntries;
  return {
    ...dto,
    payload: { ...dto.payload, priceEntries },
    referenceState: {
      specificationIds: [...new Set(
        [
          ...specificationReferenceDocuments
            .map((document) => optionalString(asRow(document)?.specificationId)),
          ...structuredRows(payloadFor(asRow(quantityMarginDocument)).slabRates)
            .map((slabRate) => optionalString(slabRate.specificationId))
        ]
          .filter((id): id is string => Boolean(id))
      )].sort()
    }
  };
}

function publicPriceVersion(row: Row): Row {
  return {
    id: requiredString(row._id),
    priceEntryId: requiredString(row.priceEntryId),
    versionNumber: requiredInteger(row.versionNumber),
    vendorId: requiredString(row.vendorId),
    uomId: requiredString(row.uomId),
    specificationId: optionalString(row.specificationId) ?? null,
    modeId: optionalString(row.modeId) ?? null,
    taxRuleId: requiredString(row.taxRuleId),
    taxVersionId: requiredString(row.taxVersionId),
    inputAmountPaise: requiredInteger(row.inputAmountPaise),
    baseAmountPaise: requiredInteger(row.baseAmountPaise),
    taxAmountPaise: requiredInteger(row.taxAmountPaise),
    totalAmountPaise: requiredInteger(row.totalAmountPaise),
    treatment: requiredString(row.treatment),
    effectiveFrom: requiredDate(row.effectiveFrom).toISOString(),
    effectiveTo: optionalDate(row.effectiveTo)?.toISOString() ?? null,
    status: requiredString(row.status),
    reviewRequired: row.reviewRequired === true
  };
}

function referencedPriceVersionIds(pricing: Row): string[] {
  if (!Array.isArray(pricing.priceEntries)) return [];
  return pricing.priceEntries.flatMap((entry) => {
    const reference = asRow(entry);
    return reference?.operation === "reference" && typeof reference.priceVersionId === "string"
      ? [reference.priceVersionId]
      : [];
  });
}

export function completenessForRows(mainLineId: string, rows: Row[]): KnowledgeCompletenessSummary {
  const overview = payloadFor(rows.find((row) => row.sectionKey === "overview"));
  return deriveKnowledgeCompleteness({
    identity: {
      basketId: "resolved-by-main-line",
      mainLineId,
      uomId: optionalString(overview.uomId) ?? null
    },
    sections: completenessInputs(rows)
  });
}

function completenessInputs(rows: Row[]): KnowledgeCompletenessSectionInput[] {
  return rows.map((row) => {
    const sectionKey = requiredString(row.sectionKey) as KnowledgeSectionKey;
    const payload = payloadFor(row);
    const validationFindings = knowledgeModeConfigurationPayloads(payload).flatMap(({ modeTier, payload: tierPayload }) =>
      activationCompletenessFindings(sectionKey, tierPayload).map(finding => ({ ...finding,
        ...(modeTier === "signature" ? {} : { message: `${modeTier}: ${finding.message}` }) })));
    if (sectionKey === "advanced") {
      const overview = payloadFor(rows.find(row => row.sectionKey === "overview"));
      const selected = Object.hasOwn(overview, "applicableTiers") ? stringArray(overview.applicableTiers) : ["signature"];
      for (const tier of selected) if (tier !== "signature" && isKnowledgeModeTier(tier) && !rows.some(row =>
        isKnowledgeModeSection(row.sectionKey) && hasKnowledgeSectionContent(knowledgeModeTierPayload(row.payload, tier)))) {
        validationFindings.push({ code: "MODE_TIER_NOT_CONFIGURED", message: `${tier} Mode is not configured.`, blocking: false });
      }
    }
    return {
      sectionKey,
      applicability: requiredString(row.applicability) as KnowledgeSectionApplicability,
      payload,
      ...(validationFindings.length > 0 ? { validationFindings } : {})
    };
  });
}

function activationCompletenessFindings(
  sectionKey: KnowledgeSectionKey,
  payload: Row
): NonNullable<KnowledgeCompletenessSectionInput["validationFindings"]> {
  if (sectionKey !== "advanced") return [];
  const hasUnresolvedExecutionRecovery = structuredRows(payload.modeConfigurations).some(
    (configuration) =>
      configuration.modeKind === "execution" &&
      !Object.hasOwn(configuration, "executionSource") &&
      !optionalString(configuration.modeId)
  );
  if (!hasUnresolvedExecutionRecovery) return [];
  return [{
    code: "UNSCOPED_EXECUTION_RECOVERY_REQUIRED",
    message: "Assign every saved Execution configuration to Sub-Vendor or In-house, or remove it before activation.",
    blocking: true
  }];
}

const TEMPORARY_ITEM_SECTIONS: readonly KnowledgeSectionKey[] = ["overview", "advanced", "pricing", "recommendations", "quality", "design"];

function emptyCompleteness(mainLineId: string, itemType?: "main_line" | "temporary"): KnowledgeCompletenessSummary {
  return deriveKnowledgeCompleteness({
    identity: { basketId: "resolved-by-main-line", mainLineId, uomId: null },
    sections: AI_ESTIMATOR_KNOWLEDGE_SECTION_KEYS.map((sectionKey) => ({
      sectionKey,
      applicability: itemType === "temporary" && !TEMPORARY_ITEM_SECTIONS.includes(sectionKey) ? "not_applicable" : "not_configured",
      payload: {}
    }))
  });
}

function revisionCompletenessDto(row: Row): KnowledgeCompletenessSummary {
  if (row.category === "material" && row.status === "draft") {
    return materialCompleteness(row.material as KnowledgeRevision["material"], row.materialItems as KnowledgeRevision["materialItems"]);
  }
  return completenessDto(row.completeness, row.category === "material");
}

function completenessDto(value: unknown, material = false): KnowledgeCompletenessSummary {
  const row = asRow(value);
  if (!row || !Array.isArray(row.sections) || !Array.isArray(row.blockers) || !Array.isArray(row.warnings)) {
    unresolved("Knowledge completeness is unavailable.");
  }
  const historical = structuredClone(row) as unknown as KnowledgeCompletenessSummary;
  return material ? historical : { ...historical, percentage: countConfiguredKnowledgeWorkspaceTabs(historical.sections).percentage };
}

function sectionGraphIssues(rows: Row[]): string[] {
  const issues: string[] = [];
  const execution = payloadFor(rows.find((row) => row.sectionKey === "execution"));
  const steps = activeStructuredRows(execution.steps);
  const activeStepIds = new Set(steps.map((step) => requiredString(step.id)));
  const nodeIds = steps.map((step) => requiredString(step.id));
  const edges = steps.flatMap((step) => stringArray(step.dependencyStepIds)
    .filter((dependency) => activeStepIds.has(dependency))
    .map((dependency) => ({
      fromId: dependency,
      toId: requiredString(step.id)
    })));
  issues.push(...validateAcyclicGraph(nodeIds, edges).map((issue) => issue.code));
  return issues;
}

interface KnowledgeItemEdge {
  readonly fromId: string;
  readonly toId: string;
}

interface RevisionRelationshipValidationContext {
  readonly updatedSectionKey: KnowledgeSectionKey;
  readonly updatedModeTier?: KnowledgeModeConfigurationScope;
  readonly previousPayload: Row;
}

function validateInlineItemMutationGuards(input: {
  readonly expectedVersion: number;
  readonly draftItemGuard?: KnowledgeDraftItemGuard;
  readonly draftSubBasketGuard?: KnowledgeDraftSubBasketGuard;
}): void {
  if (input.draftItemGuard !== undefined && input.draftSubBasketGuard !== undefined) {
    invalid("draftItemGuard", "Use only one inline item guard.");
  }
  if (input.draftItemGuard === undefined) return;
  const guard = asRow(input.draftItemGuard);
  if (!guard || Object.keys(guard).length !== 2
    || !Object.hasOwn(guard, "basketId") || !Object.hasOwn(guard, "subBasketId")
    || typeof guard.basketId !== "string" || guard.basketId.trim().length === 0
    || guard.basketId.length > 128 || guard.basketId !== guard.basketId.trim()
    || guard.subBasketId !== null) {
    invalid("draftItemGuard", "Identify the Main Basket and a null Sub Basket for this direct item.");
  }
  if (!Number.isSafeInteger(input.expectedVersion) || input.expectedVersion < 1) {
    invalid("expectedVersion", "Enter a valid item version.");
  }
}

function assertDraftItemGuard(line: Row, guard: KnowledgeDraftItemGuard | undefined): void {
  if (!guard) return;
  if (line.basketId !== guard.basketId || optionalString(line.subBasketId) !== undefined) {
    throw new ApiError(409, "ITEM_PARENT_MISMATCH", "The item no longer belongs directly to the selected Main Basket.");
  }
  if (line.status !== "draft") {
    throw new ApiError(409, "ITEM_FROZEN", "This item is frozen because it is no longer Draft.");
  }
}

function rethrowMainLineIdentityConflict(error: unknown): never {
  const failure = asRow(error);
  const pattern = asRow(failure?.keyPattern);
  if (failure?.code === 11000 && pattern?.basketId === 1 && pattern.nameNormalized === 1 && Object.keys(pattern).length === 2) {
    throw new ApiError(409, "DUPLICATE_IDENTITY", "An item in this Main Basket already uses that name.", {
      name: "Choose a different item name within this Main Basket."
    });
  }
  throw error;
}

/** Creation owns only fresh local documents; no document state survives a retry.
 * Use the driver's transaction wrapper, as the reference service does, so an
 * abort cannot be replaced by Mongoose resetting embedded revision documents'
 * disabled version keys. Mongo atomicity and transient-error retries remain.
 */
async function withItemCreationTransaction(operation: (session: ClientSession) => Promise<void>): Promise<void> {
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(() => operation(session));
  } finally {
    await session.endSession();
  }
}

interface SubBasketAggregateAdvance {
  readonly subBasketId: string;
  readonly previousVersion: number;
  readonly version: number;
}

async function advanceDirectSubBasketAggregateForLine(input: {
  readonly line: Row;
  readonly guard?: KnowledgeDraftSubBasketGuard;
  readonly actorId: string;
  readonly occurredAt: Date;
  readonly session: ClientSession;
}): Promise<SubBasketAggregateAdvance | null> {
  const subBasketId = optionalString(input.line.subBasketId);
  const basketId = requiredString(input.line.basketId);
  if (input.guard) {
    if (subBasketId !== input.guard.subBasketId) subBasketParentMismatch();
    if (!Number.isSafeInteger(input.guard.expectedVersion) || input.guard.expectedVersion < 1) {
      invalid("draftSubBasketGuard.expectedVersion", "Enter a valid Sub Basket version.");
    }
    return advanceDirectSubBasketAggregate({
      subBasketId: input.guard.subBasketId,
      basketId,
      expectedVersion: input.guard.expectedVersion,
      requireEveryChildDraft: true,
      actorId: input.actorId,
      occurredAt: input.occurredAt,
      session: input.session
    });
  }
  if (!subBasketId) return null;
  return advanceDirectSubBasketAggregate({
    subBasketId,
    basketId,
    actorId: input.actorId,
    occurredAt: input.occurredAt,
    session: input.session
  });
}

async function advanceDirectSubBasketAggregate(input: {
  readonly subBasketId: string;
  readonly basketId: string;
  readonly expectedVersion?: number;
  readonly requireEveryChildDraft?: boolean;
  readonly actorId: string;
  readonly occurredAt: Date;
  readonly session: ClientSession;
}): Promise<SubBasketAggregateAdvance | null> {
  const current = asRow(
    await AiEstimatorKnowledgeSubBasketModel.findById(input.subBasketId)
      .session(input.session)
      .lean()
      .exec()
  );
  if (!current) {
    if (input.expectedVersion !== undefined) notFound();
    return null;
  }
  if (requiredString(current.basketId) !== input.basketId) {
    if (input.expectedVersion !== undefined) subBasketParentMismatch();
    return null;
  }
  const previousVersion = requiredInteger(current.version);
  if (input.expectedVersion !== undefined && previousVersion !== input.expectedVersion) versionConflict();

  if (input.requireEveryChildDraft) {
    const frozenChild = await AiEstimatorKnowledgeMainLineModel.exists({
      basketId: input.basketId,
      subBasketId: input.subBasketId,
      status: { $ne: "draft" }
    }).session(input.session);
    if (frozenChild) subBasketFrozen();
  }

  const updated = asRow(
    await AiEstimatorKnowledgeSubBasketModel.findOneAndUpdate(
      {
        _id: input.subBasketId,
        basketId: input.basketId,
        ...(input.expectedVersion === undefined ? {} : { version: input.expectedVersion })
      },
      {
        $set: {
          updatedById: input.actorId,
          updatedAt: input.occurredAt
        },
        $inc: { version: 1 }
      },
      { returnDocument: "after", runValidators: true, session: input.session }
    ).lean().exec()
  );
  if (!updated) {
    if (input.expectedVersion !== undefined) versionConflict();
    return null;
  }
  return {
    subBasketId: input.subBasketId,
    previousVersion,
    version: requiredInteger(updated.version)
  };
}

async function coordinateMainLineBasketDependency(
  basketId: string,
  session: ClientSession
): Promise<void> {
  const basket = await AiEstimatorKnowledgeBasketModel.findOneAndUpdate(
    { _id: basketId, status: { $ne: "archived" } },
    { $inc: { dependencyEpoch: 1 } },
    {
      returnDocument: "after",
      runValidators: true,
      session,
      timestamps: false
    }
  ).select({ _id: 1 }).lean().exec();
  if (!basket) notFound();
}

async function coordinateNewBasketReferences(
  sectionKey: KnowledgeSectionKey,
  priorPayload: Row,
  nextPayload: Row,
  session: ClientSession
): Promise<void> {
  // Every affected parent participates, including retained references, removals,
  // inactive rules and retargeting within the same Basket. Deletion uses this
  // same parent write before checking its confirmed impact snapshot.
  const basketIds = await relationshipBasketIds([
    { sectionKey, payload: priorPayload },
    { sectionKey, payload: nextPayload }
  ], session);
  await coordinateBasketDependencies(basketIds, session);
}

async function coordinateNewModeConfigurationReferences(
  sectionKey: KnowledgeSectionKey,
  priorPayload: Row,
  nextPayload: Row,
  session: ClientSession
): Promise<void> {
  const priorIds = legacyModeConfigurationIds(sectionKey, priorPayload);
  const nextIds = legacyModeConfigurationIds(sectionKey, nextPayload);
  for (const modeId of [...nextIds].filter((id) => !priorIds.has(id)).sort()) {
    const mode = await AiEstimatorKnowledgeModeModel.findOneAndUpdate(
      { _id: modeId, status: "active" },
      { $inc: { dependencyEpoch: 1 } },
      {
        returnDocument: "after",
        runValidators: true,
        session,
        timestamps: false
      }
    ).select({ _id: 1 }).lean().exec();
    if (!mode) invalidKnowledgeReference("Mode");
  }
}

async function coordinateNewSlabRateUomReferences(
  sectionKey: KnowledgeSectionKey,
  priorPayload: Row,
  nextPayload: Row,
  session: ClientSession
): Promise<void> {
  if (sectionKey !== "quantity-margin") return;
  const priorIds = slabRateUomIds(priorPayload);
  const nextIds = slabRateUomIds(nextPayload);
  for (const uomId of [...nextIds].filter((id) => !priorIds.has(id)).sort()) {
    const uom = await AiEstimatorKnowledgeUomModel.findOneAndUpdate(
      { _id: uomId, status: "active" },
      { $inc: { dependencyEpoch: 1 } },
      {
        returnDocument: "after",
        runValidators: true,
        session,
        timestamps: false
      }
    ).select({ _id: 1 }).lean().exec();
    if (!uom) {
      const index = structuredRows(nextPayload.slabRates)
        .findIndex((row) => optionalString(row.uomId) === uomId);
      invalidRevisionSectionRules([validationIssue(
        `payload.slabRates.${Math.max(index, 0)}.uomId`,
        "INVALID_REFERENCE",
        "The selected UOM is not active or does not exist."
      )]);
    }
  }
}

async function coordinateNewPriorityReferences(
  sectionKey: KnowledgeSectionKey,
  priorPayload: Row,
  nextPayload: Row,
  session: ClientSession
): Promise<void> {
  if (sectionKey === "overview") {
    const priorPriorityId = optionalString(priorPayload.priorityId);
    const nextPriorityId = optionalString(nextPayload.priorityId);
    if (!nextPriorityId || nextPriorityId === priorPriorityId) return;
    await coordinateCanonicalMainLinePriority(nextPriorityId, session);
    return;
  }
  if (sectionKey !== "recommendations") return;

  const priorIds = recommendationPriorityIds(priorPayload);
  const nextIds = recommendationPriorityIds(nextPayload);
  for (const priorityId of [...nextIds].filter((id) => !priorIds.has(id)).sort()) {
    await coordinateActivePriority(priorityId, session);
  }
}

async function coordinateNewSurfaceReferences(
  sectionKey: KnowledgeSectionKey,
  priorPayload: Row,
  nextPayload: Row,
  session: ClientSession
): Promise<void> {
  if (sectionKey !== "overview" && sectionKey !== "scope") return;
  const priorIds = new Set(stringArray(priorPayload.surfaceIds));
  const nextIds = new Set(stringArray(nextPayload.surfaceIds));
  for (const surfaceId of [...nextIds].filter((id) => !priorIds.has(id)).sort()) {
    const surface = await AiEstimatorKnowledgeSurfaceModel.findOneAndUpdate(
      { _id: surfaceId, status: "active" },
      { $inc: { dependencyEpoch: 1 } },
      {
        returnDocument: "after",
        runValidators: true,
        session,
        timestamps: false
      }
    ).select({ _id: 1 }).lean().exec();
    if (!surface) invalidKnowledgeReference("surface");
  }
}

async function coordinateCanonicalMainLinePriority(
  priorityId: string,
  session: ClientSession
): Promise<void> {
  const canonical = findCanonicalKnowledgePriorityById(priorityId);
  if (!canonical) invalidMainLinePriority();
  const coordinated = await incrementPriorityDependencyEpoch(
    canonicalPriorityFilter(canonical),
    session
  );
  if (!coordinated) invalidMainLinePriority();
}

async function coordinateActivePriority(
  priorityId: string,
  session: ClientSession
): Promise<void> {
  const coordinated = await incrementPriorityDependencyEpoch(
    { _id: priorityId, status: "active" },
    session
  );
  if (!coordinated) invalidKnowledgeReference("priority");
}

async function incrementPriorityDependencyEpoch(
  filter: Row,
  session: ClientSession
): Promise<boolean> {
  const priority = await AiEstimatorKnowledgePriorityModel.findOneAndUpdate(
    filter,
    { $inc: { dependencyEpoch: 1 } },
    {
      returnDocument: "after",
      runValidators: true,
      session,
      timestamps: false
    }
  ).select({ _id: 1 }).lean().exec();
  return Boolean(priority);
}

function canonicalPriorityFilter(priority: CanonicalKnowledgePriority): Row {
  return {
    _id: priority.id,
    semanticTier: priority.semanticTier,
    code: priority.code,
    name: priority.name,
    displayOrder: priority.displayOrder,
    status: "active"
  };
}

function recommendationPriorityIds(payload: Row): Set<string> {
  return new Set(
    activeStructuredRows(payload.recommendations)
      .map((row) => optionalString(row.priorityId))
      .filter((id): id is string => Boolean(id))
  );
}

function slabRateUomIds(payload: Row): Set<string> {
  return new Set(
    structuredRows(payload.slabRates)
      .map((row) => optionalString(row.uomId))
      .filter((id): id is string => Boolean(id))
  );
}

async function coordinateCopiedBasketReferences(
  rows: Row[],
  session: ClientSession
): Promise<void> {
  await coordinateBasketDependencies(await relationshipBasketIds(rows, session), session);
}

async function removeMissingCopiedRelationships(rows: Row[], session: ClientSession): Promise<void> {
  const basketIds = new Set<string>();
  const mainLineIds = new Set<string>();
  const subBasketIds = new Set<string>();
  const fields = ["exclusions", "dependencies", "recommendations", "budgetAlterations"] as const;
  for (const payload of rows.flatMap(row => [payloadFor(row), ...(isKnowledgeModeSection(row.sectionKey)
    ? knowledgeModeConfigurationPayloads(row.payload).slice(1).map(tier => tier.payload) : [])])) {
    for (const field of fields) {
      for (const relation of structuredRows(payload[field])) {
        addOptionalId(basketIds, relation.targetBasketId);
        addOptionalId(mainLineIds, relation.targetMainLineId);
        addOptionalId(subBasketIds, relation.targetSubBasketId);
      }
    }
  }
  if (!basketIds.size && !mainLineIds.size && !subBasketIds.size) return;

  const [baskets, subBaskets] = await Promise.all([
    AiEstimatorKnowledgeBasketModel.find({ _id: { $in: [...basketIds] } })
      .select({ _id: 1 }).session(session).lean().exec(),
    AiEstimatorKnowledgeSubBasketModel.find({ _id: { $in: [...subBasketIds] } })
      .select({ _id: 1 }).session(session).lean().exec()
  ]);
  const existingBasketIds = new Set(baskets.map((basket) => String(basket._id)));
  const existingSubBasketIds = new Set(subBaskets.map((group) => String(group._id)));
  const missingBasketIds = new Set([...basketIds].filter((id) => !existingBasketIds.has(id)));
  const missingSubBasketIds = new Set([...subBasketIds].filter((id) => !existingSubBasketIds.has(id)));
  const missingMainLineIds = new Set<string>();
  // Share a write with target deletion so a live reference cannot disappear
  // between this read and the new Draft's commit.
  for (const id of [...mainLineIds].sort()) {
    const target = await AiEstimatorKnowledgeMainLineModel.findOneAndUpdate(
      { _id: id }, { $inc: { dependencyEpoch: 1 } },
      { returnDocument: "after", runValidators: true, session, timestamps: false }
    ).select({ _id: 1 }).lean().exec();
    if (!target) missingMainLineIds.add(id);
  }
  if (!missingBasketIds.size && !missingMainLineIds.size && !missingSubBasketIds.size) return;

  for (const payload of rows.flatMap(row => [payloadFor(row), ...(isKnowledgeModeSection(row.sectionKey)
    ? knowledgeModeConfigurationPayloads(row.payload).slice(1).map(tier => tier.payload) : [])])) {
    for (const field of fields) {
      if (!Array.isArray(payload[field])) continue;
      payload[field] = payload[field].filter((candidate: unknown) => {
        const relation = asRow(candidate);
        if (!relation) return true;
        return !(
          (optionalString(relation.targetBasketId) && missingBasketIds.has(String(relation.targetBasketId)))
          || (optionalString(relation.targetMainLineId) && missingMainLineIds.has(String(relation.targetMainLineId)))
          || (optionalString(relation.targetSubBasketId) && missingSubBasketIds.has(String(relation.targetSubBasketId)))
        );
      });
    }
  }
}

async function relationshipBasketIds(rows: Row[], session: ClientSession): Promise<Set<string>> {
  const basketIds = new Set<string>();
  const mainLineIds = new Set<string>();
  const subBasketIds = new Set<string>();
  for (const row of expandKnowledgeModeTierRows(rows)) {
    const payload = payloadFor(row);
    for (const component of structuredRows(payload.inHouseComponents)) {
      addOptionalId(basketIds, component.basketId);
      addOptionalId(subBasketIds, component.subBasketId);
    }
    for (const field of ["exclusions", "dependencies", "recommendations", "budgetAlterations"] as const) {
      for (const relation of structuredRows(payload[field])) {
        addOptionalId(basketIds, relation.targetBasketId);
        addOptionalId(mainLineIds, relation.targetMainLineId);
        addOptionalId(subBasketIds, relation.targetSubBasketId);
      }
    }
  }
  // Older relationships may contain only a child ID. Resolve its parent so
  // they use the same deletion lock as newer fully-qualified targets.
  if (mainLineIds.size) {
    const lines = await AiEstimatorKnowledgeMainLineModel.find({ _id: { $in: [...mainLineIds] } })
      .select({ basketId: 1 }).session(session).lean().exec();
    for (const line of lines) addOptionalId(basketIds, line.basketId);
  }
  if (subBasketIds.size) {
    const groups = await AiEstimatorKnowledgeSubBasketModel.find({ _id: { $in: [...subBasketIds] } })
      .select({ basketId: 1 }).session(session).lean().exec();
    for (const group of groups) addOptionalId(basketIds, group.basketId);
  }
  return basketIds;
}

async function coordinateCopiedSlabRateUomReferences(
  rows: Row[],
  session: ClientSession
): Promise<void> {
  const quantityMargin = rows.find(
    (row) => row.sectionKey === "quantity-margin"
  );
  await coordinateNewSlabRateUomReferences(
    "quantity-margin",
    {},
    payloadFor(quantityMargin),
    session
  );
}

async function coordinateCopiedPriorityReferences(
  rows: Row[],
  session: ClientSession
): Promise<void> {
  const overview = payloadFor(rows.find((row) => row.sectionKey === "overview"));
  const recommendations = payloadFor(
    rows.find((row) => row.sectionKey === "recommendations")
  );
  const mainLinePriorityId = optionalString(overview.priorityId);
  if (mainLinePriorityId) {
    await coordinateActivePriority(mainLinePriorityId, session);
  }
  const recommendationIds = recommendationPriorityIds(recommendations);
  if (mainLinePriorityId) recommendationIds.delete(mainLinePriorityId);
  for (const priorityId of [...recommendationIds].sort()) {
    await coordinateActivePriority(priorityId, session);
  }
}

async function coordinateCopiedSurfaceReferences(
  rows: Row[],
  session: ClientSession,
  requireActive: boolean
): Promise<void> {
  const surfaceIds = new Set<string>();
  for (const sectionKey of ["overview", "scope"] as const) {
    const payload = payloadFor(rows.find((row) => row.sectionKey === sectionKey));
    for (const surfaceId of stringArray(payload.surfaceIds)) surfaceIds.add(surfaceId);
  }
  for (const surfaceId of [...surfaceIds].sort()) {
    const surface = await AiEstimatorKnowledgeSurfaceModel.findOneAndUpdate(
      requireActive
        ? { _id: surfaceId, status: "active" }
        : { _id: surfaceId, status: { $ne: "archived" } },
      { $inc: { dependencyEpoch: 1 } },
      {
        returnDocument: "after",
        runValidators: true,
        session,
        timestamps: false
      }
    ).select({ _id: 1 }).lean().exec();
    if (!surface) invalidKnowledgeReference("surface");
  }
}

async function coordinateBasketDependencies(
  basketIds: ReadonlySet<string>,
  session: ClientSession
): Promise<void> {
  for (const basketId of [...basketIds].sort()) {
    const basket = await AiEstimatorKnowledgeBasketModel.findOneAndUpdate(
      { _id: basketId },
      { $inc: { dependencyEpoch: 1 } },
      {
        returnDocument: "after",
        runValidators: true,
        session,
        timestamps: false
      }
    ).select({ _id: 1 }).lean().exec();
    if (!basket) invalidKnowledgeReference("Basket");
  }
}

function legacyModeConfigurationIds(
  sectionKey: KnowledgeSectionKey,
  payload: Row
): Set<string> {
  if (sectionKey !== "advanced") return new Set();
  return new Set(
    knowledgeModeConfigurationPayloads(payload).flatMap(({ payload: tierPayload }) => [...structuredRows(tierPayload.modeConfigurations), ...activeStructuredRows(tierPayload.modeOverrides)])
      .map((entry) => optionalString(entry.modeId))
      .filter((modeId): modeId is string => Boolean(modeId))
  );
}

async function validateRevisionRelationships(
  mainLineId: string,
  rows: Row[],
  session: ClientSession,
  context?: RevisionRelationshipValidationContext,
  pendingGraph?: ReadonlyMap<string, Row[]>
): Promise<void> {
  validateStoredRevisionPayloads(rows, context);
  await validateRevisionMasterReferences(rows, session, context);
  await validateRevisionSectionRules(rows, session, context);
  await validateScopeBasketReferences(rows, session);
  await validateInHouseComponentReferences(mainLineId, rows, session);
  if (!context || context.updatedSectionKey === "recommendations") {
    await validateBudgetAlterationReferences(mainLineId, rows, session);
  }
  const stepIssues = sectionGraphIssues(rows);
  if (stepIssues.length > 0) {
    throw new ApiError(409, "DEPENDENCY_CYCLE", "Execution dependencies are invalid.", {
      execution: stepIssues.join(",")
    });
  }

  const candidateRelations = itemRelationsForRows(mainLineId, rows);
  const targetIds = [...new Set(candidateRelations.map((relation) => relation.targetMainLineId))];
  if (targetIds.includes(mainLineId)) {
    throw new ApiError(409, "DEPENDENCY_CYCLE", "An estimation item cannot reference itself.");
  }
  if (targetIds.length > 0) {
    const targets = await AiEstimatorKnowledgeMainLineModel.find({
      _id: { $in: targetIds },
      ...(pendingGraph ? { $or: [
        { status: "active", activeRevisionId: { $ne: null } },
        { _id: { $in: [...pendingGraph.keys()] }, status: "draft" }
      ] } : { status: "active", activeRevisionId: { $ne: null } })
    }).select({ _id: 1, basketId: 1 }).session(session).lean().exec();
    const targetById = new Map(targets.map((target) => {
      const row = asRow(target)!;
      return [requiredString(row._id), row] as const;
    }));
    for (const relation of candidateRelations) {
      const target = targetById.get(relation.targetMainLineId);
      if (!target || (
        relation.targetBasketId && relation.targetBasketId !== requiredString(target.basketId)
      )) {
        throw new ApiError(409, "KNOWLEDGE_REFERENCE_INVALID", "A relationship target is unavailable for new use.");
      }
    }
  }

  const candidateEdges = candidateRelations
    .filter((relation) => relation.dependency)
    .map((relation) => ({ fromId: mainLineId, toId: relation.targetMainLineId }));
  const activeLines = await AiEstimatorKnowledgeMainLineModel.find({
    status: "active",
    activeRevisionId: { $ne: null },
    _id: pendingGraph ? { $nin: [...pendingGraph.keys()] } : { $ne: mainLineId }
  }).select({ _id: 1, activeRevisionId: 1 }).session(session).lean().exec();
  const activeRevisionIds = activeLines
    .map((line) => optionalString(asRow(line)?.activeRevisionId))
    .filter((id): id is string => Boolean(id));
  const activeRelationshipSections = activeRevisionIds.length === 0
    ? []
    : await AiEstimatorKnowledgeSectionModel.find({
        revisionId: { $in: activeRevisionIds },
        sectionKey: { $in: ["recommendations", "advanced"] },
        $or: [{ applicability: "configured" }, { "payload.tierConfigurations": { $exists: true } }]
      }).select({ mainLineId: 1, sectionKey: 1, payload: 1 }).session(session).lean().exec();
  const activeEdges = activeRelationshipSections.flatMap((section) => {
    const row = asRow(section)!;
    return itemRelationsForRows(requiredString(row.mainLineId), [row])
      .filter((relation) => relation.dependency)
      .map((relation) => ({ fromId: requiredString(row.mainLineId), toId: relation.targetMainLineId }));
  });
  const pendingEdges = pendingGraph ? [...pendingGraph.entries()]
    .filter(([id]) => id !== mainLineId)
    .flatMap(([id, sections]) => itemRelationsForRows(id, sections)
      .filter((relation) => relation.dependency)
      .map((relation) => ({ fromId: id, toId: relation.targetMainLineId }))) : [];
  const edges: KnowledgeItemEdge[] = [...activeEdges, ...pendingEdges, ...candidateEdges];
  const nodes = [...new Set(edges.flatMap((edge) => [edge.fromId, edge.toId]))];
  const graphIssues = validateAcyclicGraph(nodes, edges);
  if (graphIssues.length > 0) {
    throw new ApiError(409, "DEPENDENCY_CYCLE", "Estimation item dependencies are invalid.", {
      relationships: graphIssues.map((issue) => issue.code).join(",")
    });
  }
}

export interface KnowledgeProposalMasterResolver {
  readonly uom: (id: string) => { readonly decimalScale: number; readonly code?: string; readonly name?: string } | undefined;
  readonly hasSurface: (id: string) => boolean;
}

async function validateRevisionMasterReferences(
  rows: Row[],
  session: ClientSession,
  context?: RevisionRelationshipValidationContext,
  masters?: KnowledgeProposalMasterResolver
): Promise<void> {
  const overview = payloadFor(rows.find((row) => row.sectionKey === "overview"));
  const scope = payloadFor(rows.find((row) => row.sectionKey === "scope"));
  const recommendations = payloadFor(rows.find((row) => row.sectionKey === "recommendations"));
  const advancedPayloads = knowledgeModeConfigurationPayloads(payloadFor(rows.find((row) => row.sectionKey === "advanced")));
  const execution = payloadFor(rows.find((row) => row.sectionKey === "execution"));

  const uomIds = new Set<string>();
  addOptionalId(uomIds, overview.uomId);
  for (const productivity of activeStructuredRows(execution.productivity)) {
    addOptionalId(uomIds, productivity.uomId);
  }

  const priorityIds = new Set<string>();
  for (const entry of activeStructuredRows(recommendations.recommendations)) {
    addOptionalId(priorityIds, entry.priorityId);
  }

  const modeIds = new Set<string>([
    ...stringArray(overview.modeIds),
    ...stringArray(scope.modeIds)
  ]);
  for (const entry of advancedPayloads.flatMap(({ payload }) => activeStructuredRows(payload.modeOverrides))) {
    addOptionalId(modeIds, entry.modeId);
  }
  const legacyModeConfigurationReferences = advancedPayloads.flatMap(({ modeTier, payload }) => structuredRows(payload.modeConfigurations)
    .map((entry, index) => ({
      modeId: optionalString(entry.modeId),
      path: `${modeTier === "signature" ? "payload" : `payload.tierConfigurations.${modeTier}.payload`}.modeConfigurations.${index}.modeId`
    })))
    .filter((entry): entry is { modeId: string; path: string } => Boolean(entry.modeId));
  for (const entry of legacyModeConfigurationReferences) modeIds.add(entry.modeId);

  const surfaceIds = new Set<string>([
    ...stringArray(overview.surfaceIds),
    ...stringArray(scope.surfaceIds)
  ]);

  for (const id of uomIds) if (masters?.uom(id)) uomIds.delete(id);
  if (uomIds.size > 0 && await AiEstimatorKnowledgeUomModel.countDocuments({
    _id: { $in: [...uomIds] },
    status: "active"
  }).session(session).exec() !== uomIds.size) invalidKnowledgeReference("UOM");
  if (priorityIds.size > 0 && await AiEstimatorKnowledgePriorityModel.countDocuments({
    _id: { $in: [...priorityIds] },
    status: "active"
  }).session(session).exec() !== priorityIds.size) invalidKnowledgeReference("priority");
  if (modeIds.size > 0) {
    const activeModes = await AiEstimatorKnowledgeModeModel.find({
      _id: { $in: [...modeIds] },
      status: "active"
    }).select({ _id: 1 }).session(session).lean().exec();
    const activeModeIds = new Set(activeModes.map((document) => requiredString(asRow(document)?._id)));
    const unavailableConfigurations = legacyModeConfigurationReferences.filter(
      ({ modeId }) => !activeModeIds.has(modeId)
    );
    if (unavailableConfigurations.length > 0) {
      invalidRevisionSectionRules(unavailableConfigurations.map(({ path }) => validationIssue(
        path,
        "INVALID_REFERENCE",
        "The selected Mode reference is not active or does not exist."
      )));
    }
    if (activeModeIds.size !== modeIds.size) invalidKnowledgeReference("mode");
  }
  if (!context && surfaceIds.size > 0) {
    await requireActiveSurfaceReferences(
      stringArray(overview.surfaceIds).filter((id) => !masters?.hasSurface(id)),
      stringArray(scope.surfaceIds).filter((id) => !masters?.hasSurface(id)),
      session
    );
  }
}

async function fenceDimensionUom(overview: Row, session: ClientSession): Promise<void> {
  if (overview.dimensionsMandatory !== true || !optionalString(overview.uomId)) return;
  await AiEstimatorKnowledgeUomModel.updateOne({ _id: overview.uomId, status: "active" },
    { $inc: { dependencyEpoch: 1 } }, { session, timestamps: false });
}

async function validateRevisionSectionRules(
  rows: Row[],
  session: ClientSession,
  context?: RevisionRelationshipValidationContext,
  masters?: KnowledgeProposalMasterResolver
): Promise<void> {
  const issues: KnowledgeValidationIssue[] = [];
  const overview = payloadFor(rows.find((row) => row.sectionKey === "overview"));
  const quantityMarginSection = rows.find((row) => row.sectionKey === "quantity-margin");
  const quantityMargin = payloadFor(quantityMarginSection);
  const execution = payloadFor(rows.find((row) => row.sectionKey === "execution"));

  const overviewUomId = optionalString(overview.uomId);
  if (overview.dimensionsMandatory === true) {
    const uom = overviewUomId ? masters?.uom(overviewUomId) ?? asRow(await AiEstimatorKnowledgeUomModel.findOne({ _id: overviewUomId, status: "active" })
      .select({ _id: 1, code: 1, name: 1, decimalScale: 1 }).session(session).lean().exec()) : null;
    if (!uom || !resolveEstimateDimensionRule({ ...uom, id: overviewUomId })) issues.push(validationIssue(
      "payload.dimensionsMandatory", "UNSUPPORTED_DIMENSION_UOM", "Dimensions require a supported area UOM (square feet, metres, centimetres, millimetres, inches or yards)."
    ));
  }

  if (quantityMarginSection?.applicability === "configured") {
    const slabValue = quantityMargin.quantitySlabs;
    if (slabValue !== undefined && !Array.isArray(slabValue)) {
      issues.push(validationIssue(
        "payload.quantitySlabs",
        "INVALID_QUANTITY_SLABS",
        "Quantity slabs must be an array."
      ));
    } else if (Array.isArray(slabValue) && slabValue.length > 0) {
      if (!overviewUomId) {
        invalidKnowledgeReference("Overview UOM");
      }
      const uom = masters?.uom(overviewUomId!) ?? asRow(await AiEstimatorKnowledgeUomModel.findOne({
        _id: overviewUomId,
        status: "active"
      }).select({ decimalScale: 1 }).session(session).lean().exec());
      if (!uom) invalidKnowledgeReference("Overview UOM");
      const decimalScale = requiredInteger(uom.decimalScale);
      const gapBehavior = quantityMargin.gapBehavior;
      if (!AI_ESTIMATOR_KNOWLEDGE_QUANTITY_GAP_BEHAVIORS.includes(
        gapBehavior as KnowledgeQuantityGapBehavior
      )) {
        issues.push(validationIssue(
          "payload.gapBehavior",
          "INVALID_GAP_BEHAVIOR",
          "Quantity slab gap behavior is invalid."
        ));
      } else {
        issues.push(...validateQuantitySlabs({
          slabs: slabValue as KnowledgeQuantitySlab[],
          decimalScale,
          gapBehavior: gapBehavior as KnowledgeQuantityGapBehavior
        }).map((issue) => ({
          ...issue,
          path: issue.path.replace(/^slabs/u, "payload.quantitySlabs")
        })));
      }
    }
  }

  issues.push(...await slabRateRevisionIssues(rows, session, context, masters));

  const productivity = activeStructuredRows(execution.productivity);
  const productivityUomIds = [...new Set(productivity
    .map((rule) => optionalString(rule.uomId))
    .filter((id): id is string => Boolean(id)))];
  const productivityUoms = productivityUomIds.length === 0
    ? []
    : await AiEstimatorKnowledgeUomModel.find({
        _id: { $in: productivityUomIds },
        status: "active"
      }).select({ _id: 1, decimalScale: 1 }).session(session).lean().exec();
  const productivityScales = new Map(productivityUoms.map((document) => {
    const row = asRow(document)!;
    return [requiredString(row._id), requiredInteger(row.decimalScale)] as const;
  }));
  for (const id of productivityUomIds) {
    const local = masters?.uom(id);
    if (local) productivityScales.set(id, local.decimalScale);
  }
  for (const [index, candidate] of structuredRows(execution.productivity).entries()) {
    if (candidate.active === false) continue;
    const uomId = optionalString(candidate.uomId);
    const scale = uomId ? productivityScales.get(uomId) : undefined;
    if (scale === undefined || typeof candidate.value !== "string") continue;
    try {
      parseScaledDecimal(candidate.value, scale);
    } catch (error) {
      issues.push(validationIssue(
        `payload.productivity.${index}.value`,
        "INVALID_DECIMAL",
        error instanceof Error ? error.message : "Enter a value matching the referenced UOM precision."
      ));
    }
  }

  if (issues.length > 0) invalidRevisionSectionRules(issues);
}

async function slabRateRevisionIssues(
  rows: Row[],
  session: ClientSession,
  context?: RevisionRelationshipValidationContext,
  masters?: KnowledgeProposalMasterResolver
): Promise<KnowledgeValidationIssue[]> {
  const issues: KnowledgeValidationIssue[] = [];
  const pricing = payloadFor(rows.find((row) => row.sectionKey === "pricing"));
  const quantityMargin = payloadFor(
    rows.find((row) => row.sectionKey === "quantity-margin")
  );
  const slabRates = structuredRows(
    quantityMargin.slabRates
  ) as unknown as KnowledgeSlabRate[];
  if (slabRates.length === 0) return issues;

  const specificationIds = new Set(
    structuredRows(pricing.specifications)
      .map((specification) => optionalString(specification.id) ?? optionalString(specification._id))
      .filter((id): id is string => Boolean(id))
  );
  const uomIds = [...new Set(slabRates.map((slabRate) => slabRate.uomId))];
  const uomDocuments = await AiEstimatorKnowledgeUomModel.find({
    _id: { $in: uomIds }
  }).select({ _id: 1, decimalScale: 1, status: 1 }).session(session).lean().exec();
  const uoms = new Map(uomDocuments.map((document) => {
    const row = asRow(document)!;
    return [requiredString(row._id), row] as const;
  }));
  const priorSlabRates = context?.updatedSectionKey === "quantity-margin"
    ? new Map(structuredRows(context.previousPayload.slabRates).map((row) => [optionalString(row.id), row]))
    : null;

  slabRates.forEach((slabRate, index) => {
    const path = `payload.slabRates.${index}`;
    if (!specificationIds.has(slabRate.specificationId)) {
      issues.push(validationIssue(
        `${path}.specificationId`,
        "INVALID_REFERENCE",
        "The selected Specification does not exist in this revision's Pricing section."
      ));
    }
    const localUom = masters?.uom(slabRate.uomId);
    const uom = uoms.get(slabRate.uomId);
    const prior = priorSlabRates?.get(slabRate.id);
    const retainedUnavailableReference = context !== undefined && (
      context.updatedSectionKey !== "quantity-margin" ||
      optionalString(prior?.uomId) === slabRate.uomId
    );
    if (!localUom && (!uom || (uom.status !== "active" && !retainedUnavailableReference))) {
      issues.push(validationIssue(
        `${path}.uomId`,
        "INVALID_REFERENCE",
        "The selected UOM is not active or does not exist."
      ));
      return;
    }
    try {
      const scaledQuantity = parseScaledDecimal(
        slabRate.quantity,
        requiredInteger(localUom?.decimalScale ?? uom!.decimalScale)
      );
      if (scaledQuantity === 0n) {
        issues.push(validationIssue(
          `${path}.quantity`,
          "INVALID_RANGE",
          "Quantity must be greater than zero."
        ));
        return;
      }
      calculateSlabRateEstimatedCost({
        unitRatePaise: slabRate.unitRatePaise,
        quantity: slabRate.quantity,
        quantityScale: requiredInteger(localUom?.decimalScale ?? uom!.decimalScale)
      });
    } catch (error) {
      const calculationError = error instanceof KnowledgeCalculationError
        ? error
        : null;
      const derivedCostOverflow = calculationError?.code === "UNSAFE_RESULT";
      issues.push(validationIssue(
        derivedCostOverflow ? `${path}.unitRatePaise` : `${path}.quantity`,
        derivedCostOverflow ? "UNSAFE_RESULT" : "INVALID_DECIMAL",
        derivedCostOverflow
          ? "Quantity multiplied by Unit rate exceeds the supported paise boundary."
          : error instanceof Error
            ? error.message
            : "Enter a Quantity matching the selected UOM precision."
      ));
    }
  });
  return issues;
}

function validateStoredRevisionPayloads(rows: Row[], context?: RevisionRelationshipValidationContext): void {
  const updatedSectionKey = context?.updatedSectionKey;
  for (const row of rows) {
    const sectionKey = requiredString(row.sectionKey) as KnowledgeSectionKey;
    if (sectionKey === "advanced" && updatedSectionKey === "advanced" && context?.updatedModeTier) {
      validatePreservedModeNamespaces(sectionKey, payloadFor(row), context.previousPayload, context.updatedModeTier);
    } else if (sectionKey === "advanced" && updatedSectionKey && updatedSectionKey !== "advanced") {
      // Editing another section must leave historical margins available for later repair.
      // The advanced payload is unchanged here; activation has no updated-section context.
      const issues = validateKnowledgeSectionPayload(sectionKey, payloadFor(row))
        .filter(({ code }) => code !== "INVALID_LISNO_MARGIN_INCREMENT");
      if (issues.length > 0) invalidRevisionSectionRules(issues);
    } else {
      validateSectionPayloadOrThrow(sectionKey, payloadFor(row));
    }
  }
}

async function validateScopeBasketReferences(rows: Row[], session: ClientSession): Promise<void> {
  const scope = payloadFor(rows.find((row) => row.sectionKey === "scope"));
  const basketIds = new Set<string>();
  for (const exclusion of activeStructuredRows(scope.exclusions)) {
    addOptionalId(basketIds, exclusion.targetBasketId);
  }
  if (basketIds.size > 0 && await AiEstimatorKnowledgeBasketModel.countDocuments({
    _id: { $in: [...basketIds] },
    status: "active"
  }).session(session).exec() !== basketIds.size) invalidKnowledgeReference("Basket");
}

async function validateBudgetAlterationReferences(mainLineId: string, rows: Row[], session: ClientSession): Promise<void> {
  const rules = structuredRows(payloadFor(rows.find((row) => row.sectionKey === "recommendations")).budgetAlterations);
  const basketIds = new Set<string>();
  const lineIds = new Set<string>();
  for (const [index, rule] of rules.entries()) {
    if (rule.active === false) continue;
    const path = `payload.budgetAlterations.${index}`;
    const reject = (field: string, message: string): never => invalidRevisionSectionRules([validationIssue(`${path}.${field}`, "INVALID_REFERENCE", message)]);
    const normalizedTarget = normalizeKnowledgeBudgetAlterationTarget(rule);
    if (!normalizedTarget) reject("targetKind", "Select a valid recommendation target type.");
    const basketId = optionalString(rule.targetBasketId);
    if (!basketId || !await AiEstimatorKnowledgeBasketModel.exists({ _id: basketId, status: "active" }).session(session)) {
      reject("targetBasketId", "Select an available Main Basket.");
    }
    basketIds.add(basketId!);
    const subBasketId = optionalString(rule.targetSubBasketId) ?? null;
    if (normalizedTarget!.targetKind === "sub_basket") {
      if (!subBasketId || !await AiEstimatorKnowledgeSubBasketModel.exists({ _id: subBasketId, basketId }).session(session)) {
        reject("targetSubBasketId", "Select a Sub Basket belonging to this Main Basket.");
      }
      const children = await AiEstimatorKnowledgeMainLineModel.find({
        basketId,
        subBasketId,
        status: { $in: ["draft", "active"] }
      }).select({ _id: 1 }).session(session).lean().exec();
      const childIds = children.map((child) => String(child._id));
      if (childIds.includes(mainLineId)) {
        reject("targetSubBasketId", "Select a Sub Basket that does not contain this item.");
      }
      for (const childId of childIds) lineIds.add(childId);
      continue;
    }
    if (subBasketId && !await AiEstimatorKnowledgeSubBasketModel.exists({ _id: subBasketId, basketId }).session(session)) {
      reject("targetSubBasketId", "Select a Sub Basket belonging to this Main Basket.");
    }
    const targetId = optionalString(rule.targetMainLineId);
    if (targetId === mainLineId) reject("targetMainLineId", "Select a different related item.");
    const target = await AiEstimatorKnowledgeMainLineModel.findOne({
      _id: targetId, basketId, subBasketId, status: { $in: ["draft", "active"] },
      itemType: rule.targetType === "temporary" ? "temporary" : { $ne: "temporary" }
    }).select({ _id: 1 }).session(session).lean().exec();
    if (!target) reject("targetMainLineId", "Select an available related item belonging to the chosen Main Basket and Sub Basket.");
    lineIds.add(targetId!);
  }
  // Share writes with target deletion/status changes so reference validation cannot race them.
  await coordinateBasketDependencies(basketIds, session);
  for (const targetId of [...lineIds].sort()) {
    const target = await AiEstimatorKnowledgeMainLineModel.findOneAndUpdate(
      { _id: targetId, status: { $in: ["draft", "active"] } },
      { $inc: { dependencyEpoch: 1 } },
      { returnDocument: "after", runValidators: true, session, timestamps: false }
    ).select({ _id: 1 }).lean().exec();
    if (!target) invalidKnowledgeReference("related item");
  }
}

function structuredRows(value: unknown): Row[] {
  if (value === undefined || value === null) return [];
  const candidates = Array.isArray(value) ? value : [value];
  return candidates.map(asRow).filter((row): row is Row => Boolean(row));
}

function activeStructuredRows(value: unknown): Row[] {
  return structuredRows(value).filter((row) => row.active !== false);
}

function validationIssue(path: string, code: string, message: string): KnowledgeValidationIssue {
  return { path, code, message };
}

function invalidRevisionSectionRules(issues: readonly KnowledgeValidationIssue[]): never {
  throw new ApiError(
    400,
    "VALIDATION_ERROR",
    "Request validation failed.",
    Object.fromEntries(issues.map((issue) => [issue.path, issue.message]))
  );
}

function addOptionalId(target: Set<string>, value: unknown): void {
  const id = optionalString(value);
  if (id) target.add(id);
}

/* Section saves keep a Surface that was deactivated after it was assigned, so
   activation is the first place the actor learns it is stale. Name the Surface
   rather than the reference: a bare "surface is unavailable" cannot be acted on,
   and legacy Scope IDs have no editor at all, so they need saying out loud. */
async function requireActiveSurfaceReferences(
  overviewSurfaceIds: readonly string[],
  scopeSurfaceIds: readonly string[],
  session: ClientSession
): Promise<void> {
  const referencedIds = new Set([...overviewSurfaceIds, ...scopeSurfaceIds]);
  if (referencedIds.size === 0) return;

  const surfaces = await AiEstimatorKnowledgeSurfaceModel
    .find({ _id: { $in: [...referencedIds] } })
    .select({ _id: 1, name: 1, status: 1 })
    .session(session)
    .lean()
    .exec();
  const activeIds = new Set<string>();
  const namesById = new Map<string, string>();
  for (const document of surfaces) {
    const row = asRow(document);
    if (!row) continue;
    const id = requiredString(row._id);
    const name = optionalString(row.name);
    if (name) namesById.set(id, name);
    if (row.status === "active") activeIds.add(id);
  }

  const unavailableIds = [...referencedIds].filter((id) => !activeIds.has(id));
  if (unavailableIds.length === 0) return;

  /* Stable IDs stay out of every user-facing string; a Surface that no longer
     exists is described, never identified. */
  const describe = (ids: readonly string[]) => [...new Set(
    ids.map((id) => namesById.get(id) ?? "a Surface that no longer exists")
  )].sort((left, right) => left.localeCompare(right)).join(", ");

  const overviewReferenced = new Set(overviewSurfaceIds);
  const unavailableInOverview = unavailableIds.filter((id) => overviewReferenced.has(id));
  const unavailableInScopeOnly = unavailableIds.filter((id) => !overviewReferenced.has(id));
  const fields: Record<string, string> = {};
  if (unavailableInOverview.length > 0) {
    fields["payload.surfaceIds"] =
      `Remove or reactivate ${describe(unavailableInOverview)} before activating.`;
  }
  if (unavailableInScopeOnly.length > 0) {
    fields["scope.surfaceIds"] =
      `Legacy Scope data still references ${describe(unavailableInScopeOnly)}.`;
  }

  throw new ApiError(
    409,
    "KNOWLEDGE_REFERENCE_INVALID",
    `An active surface reference is unavailable: ${describe(unavailableIds)}.`,
    fields
  );
}

function invalidKnowledgeReference(label: string): never {
  throw new ApiError(
    409,
    "KNOWLEDGE_REFERENCE_INVALID",
    `An active ${label} reference is unavailable.`
  );
}

function invalidSpecificationRemoval(): never {
  throw new ApiError(
    409,
    "KNOWLEDGE_REFERENCE_INVALID",
    "A Specification referenced by saved pricing cannot be removed.",
    {
      "payload.specifications":
        "This Specification is retained because immutable saved price history references it; edit it or keep it in this revision."
    }
  );
}

function invalidSlabSpecificationRemoval(): never {
  throw new ApiError(
    409,
    "KNOWLEDGE_REFERENCE_INVALID",
    "A Specification referenced by a saved quantity slab cannot be removed.",
    {
      "payload.specifications":
        "Remove and save every priced quantity slab that references this Specification before removing it."
    }
  );
}

function invalidMainLinePriority(): never {
  invalidRevisionSectionRules([validationIssue(
    "payload.priorityId",
    "INVALID_REFERENCE",
    "Select an active canonical Priority."
  )]);
}

export function itemRelationsForRows(mainLineId: string, rows: Row[]): Array<{
  targetMainLineId: string;
  targetBasketId: string | null;
  dependency: boolean;
}> {
  if (rows.some(row => isKnowledgeModeSection(row.sectionKey) && Object.hasOwn(payloadFor(row), "tierConfigurations"))) {
    const relations = expandKnowledgeModeTierRows(rows).flatMap(row => itemRelationsForRows(mainLineId, [row]));
    return [...new Map(relations.map(relation => [JSON.stringify([relation.targetMainLineId, relation.targetBasketId, relation.dependency]), relation])).values()];
  }
  const relations: Array<{
    targetMainLineId: string;
    targetBasketId: string | null;
    dependency: boolean;
  }> = [];
  for (const row of rows) {
    const payload = payloadFor(row);
    /* Recommendations and their Exclusions are free text now, so only the
       stable-ID relationships still form edges. */
    const candidates = row.sectionKey === "advanced"
      ? payload.dependencies
      : row.sectionKey === "scope"
        ? payload.exclusions
        : null;
    if (!Array.isArray(candidates)) continue;
    for (const candidate of candidates) {
      const relation = asRow(candidate);
      if (relation?.active === false) continue;
      const targetMainLineId = optionalString(relation?.targetMainLineId);
      const targetBasketId = optionalString(relation?.targetBasketId) ?? null;
      if (!targetMainLineId) {
        if (row.sectionKey === "scope" && targetBasketId) continue;
        invalid("payload.targetMainLineId", "Relationship targets require a stable Estimation Item ID.");
      }
      relations.push({
        targetMainLineId,
        targetBasketId,
        dependency: row.sectionKey === "advanced" || relation?.dependency === true
      });
    }
  }
  const keys = new Set<string>();
  for (const relation of relations) {
    const key = `${mainLineId}\u0000${relation.targetMainLineId}\u0000${relation.dependency}`;
    if (keys.has(key)) {
      throw new ApiError(409, "DUPLICATE_REFERENCE", "Relationship targets must be unique.");
    }
    keys.add(key);
  }
  return relations;
}

async function hasInboundReference(mainLineId: string, session: ClientSession): Promise<boolean> {
  const activeLines = await AiEstimatorKnowledgeMainLineModel.find({
    status: "active",
    activeRevisionId: { $ne: null }
  }).select({ activeRevisionId: 1 }).session(session).lean().exec();
  const activeRevisionIds = activeLines
    .map((line) => optionalString(asRow(line)?.activeRevisionId))
    .filter((id): id is string => Boolean(id));
  if (activeRevisionIds.length === 0) return false;
  const sections = await AiEstimatorKnowledgeSectionModel.find({
    revisionId: { $in: activeRevisionIds },
    sectionKey: { $in: ["scope", "recommendations", "advanced"] },
    $or: [{ applicability: "configured" }, { "payload.tierConfigurations": { $exists: true } }]
  }).select({ mainLineId: 1, sectionKey: 1, payload: 1 }).session(session).lean().exec();
  return sections.some((section) => {
    const row = asRow(section)!;
    return itemRelationsForRows(requiredString(row.mainLineId), [row])
      .some((relation) => relation.targetMainLineId === mainLineId);
  });
}

interface CopiedPriceReference {
  readonly priceEntryId: string;
  readonly priceVersionId: string;
}

async function cloneRevisionPrices(input: {
  sourcePrices: Row[];
  targetMainLineId: string;
  targetRevisionId: string;
  actorId: string;
  occurredAt: Date;
  session: ClientSession;
  uuid: () => string;
  audit: Pick<AuditService, "appendInMongoTransaction">;
  reviewRequired: boolean;
  remapPriceEntryIds: boolean;
}): Promise<Map<string, CopiedPriceReference>> {
  const references = new Map<string, CopiedPriceReference>();
  const priceEntryIds = new Map<string, string>();
  for (const source of input.sourcePrices) {
    const sourcePriceVersionId = requiredString(source._id);
    const sourcePriceEntryId = requiredString(source.priceEntryId);
    let targetPriceEntryId = sourcePriceEntryId;
    if (input.remapPriceEntryIds) {
      targetPriceEntryId = priceEntryIds.get(sourcePriceEntryId) ?? knowledgeId("price-entry", input.uuid());
      priceEntryIds.set(sourcePriceEntryId, targetPriceEntryId);
    }
    const targetPriceVersionId = knowledgeId("price-version", input.uuid());
    await AiEstimatorKnowledgePriceVersionModel.create([{
      _id: targetPriceVersionId,
      mainLineId: input.targetMainLineId,
      revisionId: input.targetRevisionId,
      priceEntryId: targetPriceEntryId,
      scopeKey: requiredString(source.scopeKey),
      versionNumber: requiredInteger(source.versionNumber),
      vendorId: requiredString(source.vendorId),
      uomId: requiredString(source.uomId),
      specificationId: optionalString(source.specificationId) ?? null,
      modeId: optionalString(source.modeId) ?? null,
      taxRuleId: requiredString(source.taxRuleId),
      taxVersionId: requiredString(source.taxVersionId),
      currency: requiredString(source.currency),
      treatment: requiredString(source.treatment),
      inputAmountPaise: requiredInteger(source.inputAmountPaise),
      baseAmountPaise: requiredInteger(source.baseAmountPaise),
      taxAmountPaise: requiredInteger(source.taxAmountPaise),
      totalAmountPaise: requiredInteger(source.totalAmountPaise),
      effectiveFrom: requiredDate(source.effectiveFrom),
      effectiveTo: optionalDate(source.effectiveTo),
      status: input.reviewRequired ? "draft" : requiredString(source.status),
      reviewRequired: input.reviewRequired,
      version: 1,
      createdById: input.actorId,
      updatedById: input.actorId,
      createdAt: input.occurredAt,
      updatedAt: input.occurredAt
    }], { session: input.session });
    references.set(sourcePriceVersionId, {
      priceEntryId: targetPriceEntryId,
      priceVersionId: targetPriceVersionId
    });
    await input.audit.appendInMongoTransaction({
      actorId: input.actorId,
      action: "ai_estimator_knowledge_price_version_created",
      entityType: "ai_estimator_knowledge_price_version",
      entityId: targetPriceVersionId,
      occurredAt: input.occurredAt.toISOString(),
      newValues: {
        mainLineId: input.targetMainLineId,
        revisionId: input.targetRevisionId,
        priceEntryId: targetPriceEntryId,
        versionNumber: requiredInteger(source.versionNumber),
        copiedFromPriceVersionId: sourcePriceVersionId,
        reviewRequired: input.reviewRequired
      }
    }, input.session);
  }
  return references;
}

function copyRevisionSections(
  rows: Row[],
  priceReferences: ReadonlyMap<string, CopiedPriceReference>,
  uuid: () => string,
  remapStepIds: boolean,
  normalizeTemporaryRecommendations: boolean
): Row[] {
  const execution = rows.find((row) => row.sectionKey === "execution");
  const executionPayload = payloadFor(execution);
  const steps = Array.isArray(executionPayload.steps) ? executionPayload.steps : [];
  const stepIds = new Map<string, string>();
  if (remapStepIds) {
    for (const step of steps) {
      const row = asRow(step);
      if (row && optionalString(row.id)) stepIds.set(requiredString(row.id), knowledgeId("step", uuid()));
    }
  }
  return rows.map((row) => {
    const payload = normalizeTemporaryRecommendations && row.sectionKey === "recommendations"
      ? normalizeRecommendationPayload(payloadFor(row))
      : structuredClone(payloadFor(row));
    if (remapStepIds && row.sectionKey === "execution" && Array.isArray(payload.steps)) {
      payload.steps = payload.steps.map((entry) => {
        const step = asRow(entry);
        if (!step) return entry;
        const oldId = requiredString(step.id);
        return {
          ...step,
          id: stepIds.get(oldId) ?? oldId,
          dependencyStepIds: stringArray(step.dependencyStepIds).map((id) => stepIds.get(id) ?? id)
        };
      });
    }
    if (row.sectionKey === "pricing" && Array.isArray(payload.priceEntries)) {
      payload.priceEntries = payload.priceEntries.map((entry) => {
        const reference = asRow(entry);
        const sourcePriceVersionId = requiredString(reference?.priceVersionId);
        const copied = priceReferences.get(sourcePriceVersionId);
        if (!copied) unresolved("A copied price reference is unavailable.");
        return {
          operation: "reference",
          priceEntryId: copied.priceEntryId,
          priceVersionId: copied.priceVersionId
        };
      });
    }
    return {
      sectionKey: requiredString(row.sectionKey),
      applicability: normalizeTemporaryRecommendations && row.sectionKey === "recommendations"
        ? hasKnowledgeSectionContent(payload) ? "configured" : "not_configured"
        : requiredString(row.applicability),
      payload
    };
  });
}

export function normalizeRecommendationPayload(payload: Row): Row {
  const normalized = structuredClone(payload);
  for (const field of ["recommendations", "exclusions", "budgetAlterations"] as const) {
    if (Array.isArray(normalized[field]) && normalized[field].length === 0) delete normalized[field];
  }
  return normalized;
}

function publicMainLine(value: unknown): Row {
  const row = asRow(value);
  if (!row) unresolved("Knowledge Main Line is corrupt.");
  return {
    id: requiredString(row._id),
    itemType: row.itemType === "temporary" ? "temporary" : "main_line",
    estimationVisibility: row.itemType !== "temporary" && row.estimationVisibility === "external" ? "external" : "internal",
    completionRequired: row.itemType === "temporary",
    basketId: requiredString(row.basketId),
    subBasketId: optionalString(row.subBasketId) ?? null,
    name: requiredString(row.name),
    description: nullableString(row.description),
    displayOrder: requiredInteger(row.displayOrder),
    status: requiredString(row.status),
    activeRevisionId: optionalString(row.activeRevisionId) ?? null,
    draftRevisionId: optionalString(row.draftRevisionId) ?? null,
    version: requiredInteger(row.version),
    createdById: requiredString(row.createdById),
    updatedById: requiredString(row.updatedById),
    createdAt: requiredDate(row.createdAt).toISOString(),
    updatedAt: requiredDate(row.updatedAt).toISOString()
  };
}

function itemMatches(item: KnowledgeItemListItem, filters: KnowledgeItemFilters): boolean {
  return (!filters.priorityId || item.priorityId === filters.priorityId) &&
    (!filters.modeId || item.modeIds.includes(filters.modeId)) &&
    (!filters.surfaceId || item.surfaceIds.includes(filters.surfaceId)) &&
    (!filters.uomId || item.uomId === filters.uomId) &&
    (!filters.vendorId || item.vendorIds.includes(filters.vendorId));
}

function allowedActions(status: string, hasDraft: boolean): string[] {
  if (status === "archived") return [];
  if (status === "active") return hasDraft
    ? ["update_section", "review_and_activate", "duplicate", "deactivate"]
    : ["create_revision", "duplicate", "deactivate"];
  if (status === "inactive") return hasDraft
    ? ["update_section", "review_and_activate", "duplicate", "archive"]
    : ["create_revision", "duplicate", "archive"];
  return ["update_section", "review_and_activate", "duplicate", "archive"];
}

function payloadFor(row: Row | null | undefined): Row {
  return asRow(row?.payload) ?? {};
}

function asRow(value: unknown): Row | null {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Row : null;
}

function requiredString(value: unknown): string {
  if (typeof value !== "string" || value.length === 0) unresolved("Required knowledge identity is unavailable.");
  return value;
}

function optionalString(value: unknown): string | undefined {
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

function nullableString(value: unknown): string | null {
  return optionalString(value) ?? null;
}

function stringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === "string") : [];
}

function requiredInteger(value: unknown): number {
  if (!Number.isSafeInteger(value)) unresolved("Required knowledge version is unavailable.");
  return value as number;
}

function requiredDate(value: unknown): Date {
  const date = value instanceof Date ? value : new Date(value as never);
  if (Number.isNaN(date.getTime())) unresolved("Required knowledge timestamp is unavailable.");
  return date;
}

function optionalDate(value: unknown): Date | null {
  if (value == null) return null;
  return requiredDate(value);
}

function validDate(value: unknown, field: string): Date {
  const date = value instanceof Date ? value : new Date(typeof value === "string" ? value : "");
  if (Number.isNaN(date.getTime())) invalid(field, "Enter a valid date and time.");
  return date;
}

function knowledgeId(kind: string, value: string): string {
  return `ai-knowledge-${kind}-${value}`;
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
}

function invalid(field: string, message: string): never {
  throw new ApiError(400, "VALIDATION_ERROR", "Request validation failed.", { [field]: message });
}

function validateSectionPayloadOrThrow(sectionKey: KnowledgeSectionKey, payload: unknown): void {
  try {
    assertValidKnowledgeSectionPayload(sectionKey, activeRowsForEnforcement(sectionKey, payload));
  } catch (error) {
    if (error instanceof KnowledgeValidationError) {
      throw new ApiError(
        400,
        "VALIDATION_ERROR",
        "Request validation failed.",
        Object.fromEntries(error.issues.map((issue) => [issue.path, issue.message]))
      );
    }
    throw error;
  }
}

function activeRowsForEnforcement(sectionKey: KnowledgeSectionKey, payload: unknown): unknown {
  const row = asRow(payload);
  if (!row) return payload;
  const projected = structuredClone(row);
  // Keep every row in structural validation. Inactive rows are immutable
  // history, not an escape hatch for malformed payloads. Only dependency
  // enforcement is projected: inactive steps contribute no edges and active
  // steps cannot depend on inactive steps.
  if (sectionKey === "execution" && Array.isArray(projected.steps)) {
    const activeIds = new Set(activeStructuredRows(projected.steps)
      .map((step) => optionalString(step.id))
      .filter((id): id is string => Boolean(id)));
    projected.steps = structuredRows(projected.steps).map((step) => step.active === false
      ? { ...step, dependencyStepIds: [] }
      : {
          ...step,
          dependencyStepIds: stringArray(step.dependencyStepIds).filter((id) => activeIds.has(id))
        });
  }
  return projected;
}

function versionConflict(): never {
  throw new ApiError(409, "VERSION_CONFLICT", "Estimation knowledge changed elsewhere.");
}

function subBasketFrozen(): never {
  throw new ApiError(409, "SUB_BASKET_FROZEN", "This Sub Basket is frozen because one or more items are no longer Draft.");
}

function subBasketParentMismatch(): never {
  throw new ApiError(409, "SUB_BASKET_PARENT_MISMATCH", "The estimation item no longer belongs to the selected Sub Basket.");
}

function immutableHistory(): never {
  throw new ApiError(409, "KNOWLEDGE_REVISION_IMMUTABLE", "Activated estimation knowledge is immutable.");
}

function notFound(): never {
  throw new ApiError(404, "NOT_FOUND", "The requested resource was not found.");
}

function unresolved(message: string): never {
  throw new ApiError(422, "KNOWLEDGE_NOT_RESOLVABLE", message);
}

/** Read-only canonical checks used before an isolated proposal becomes live. */
export async function validateKnowledgeProposalSectionRows(rows: Row[], session: ClientSession, masters?: KnowledgeProposalMasterResolver): Promise<void> {
  validateStoredRevisionPayloads(rows);
  await validateRevisionMasterReferences(rows, session, undefined, masters);
  await validateRevisionSectionRules(rows, session, undefined, masters);
  const issues = sectionGraphIssues(rows);
  if (issues.length) throw new ApiError(409, "DEPENDENCY_CYCLE", "Execution dependencies are invalid.", { execution: issues.join(",") });
}

/** Apply precisely the normal section-save reference locks to new publication rows. */
export async function coordinateKnowledgeProposalSectionReferences(sectionKey: KnowledgeSectionKey, payload: Row, session: ClientSession): Promise<void> {
  await coordinateNewDesignVendorReference(sectionKey, {}, payload, session);
  await coordinateNewBasketReferences(sectionKey, {}, payload, session);
  await coordinateNewModeConfigurationReferences(sectionKey, {}, payload, session);
  await coordinateNewPriorityReferences(sectionKey, {}, payload, session);
  await coordinateNewSurfaceReferences(sectionKey, {}, payload, session);
  await coordinateNewSlabRateUomReferences(sectionKey, {}, payload, session);
}

/** Validate new price commands without writing shared prices or provisioning GST. */
export async function validateKnowledgeProposalPriceCommands(payload: Row, session: ClientSession, masters?: KnowledgeProposalMasterResolver): Promise<void> {
  validateSectionPayloadOrThrow("pricing", payload);
  const commands = structuredRows(payload.priceEntries);
  if (!commands.length) return;
  const policy = AI_ESTIMATOR_KNOWLEDGE_FIXED_GST_POLICY;
  const rule = asRow(await AiEstimatorKnowledgeTaxRuleModel.findById(policy.rule.id).session(session).lean().exec());
  const version = asRow(await AiEstimatorKnowledgeTaxVersionModel.findById(policy.version.id).session(session).lean().exec());
  if ((rule && !isExactFixedGstRule(rule)) || (version && !isExactFixedGstVersion(version))) fixedGstPolicyMismatch();
  const windows = new Map<string, Array<{ id: string; effectiveFrom: Date; effectiveTo: Date | null }>>();
  for (const [index, command] of commands.entries()) {
    if (command.operation !== "set_budget" && command.operation !== "append") {
      throw new ApiError(409, "KNOWLEDGE_REFERENCE_INVALID", "Proposal prices must contain saved budget values, not a live price reference.");
    }
    if (command.sourcePriceVersionId != null || command.specificationId != null) {
      throw new ApiError(409, "KNOWLEDGE_REFERENCE_INVALID", "A proposal price cannot refer to a live price version or descriptive specification.");
    }
    if (command.operation === "append") assertCompatibilityAppendUsesFixedGst(command, index);
    const vendor = await AiEstimatorKnowledgeVendorModel.findOne({ _id: command.vendorId, status: "active" }).session(session).lean().exec();
    const uom = masters?.uom(String(command.uomId)) ?? await AiEstimatorKnowledgeUomModel.exists({ _id: command.uomId, status: "active" }).session(session);
    const mode = command.modeId == null ? true : await AiEstimatorKnowledgeModeModel.exists({ _id: command.modeId, status: "active" }).session(session);
    if (!vendor || (await vendorActivation(vendor, session)).effectiveStatus !== "active" || !uom || !mode) invalidKnowledgeReference("price");
    const from = validDate(command.effectiveFrom, "effectiveFrom");
    const to = command.effectiveTo == null ? null : validDate(command.effectiveTo, "effectiveTo");
    if (to && from >= to) invalid("effectiveTo", "Effective end must be later than start.");
    assertFixedGstCoverage(from, to, index);
    deriveTaxAmounts({ inputAmountPaise: requiredInteger(command.inputAmountPaise), rateBps: policy.version.rateBps, treatment: policy.version.treatment });
    if (command.operation === "set_budget" || command.status === "active") {
      const key = JSON.stringify([command.uomId, command.modeId ?? null]);
      const group = windows.get(key) ?? [];
      group.push({ id: String(index), effectiveFrom: from, effectiveTo: to });
      windows.set(key, group);
      if (findOverlappingEffectiveWindows(group).length) effectiveBudgetOverlap(`payload.priceEntries.${index}.effectiveFrom`);
    }
  }
}

/** Preserve the ordinary editor's identity and legacy compatibility rules when
 * saving isolated proposal resources. This helper performs no persistence. */
export function normalizeKnowledgeProposalSectionPayload(sectionKey: KnowledgeSectionKey, payload: Row, previousPayload: Row): Row {
  if (sectionKey === "design") return normalizeDesignRules(payload) as unknown as Row;
  if (isKnowledgeModeSection(sectionKey)) {
    if (Object.hasOwn(payload, "tierConfigurations") && !isDeepStrictEqual(payload.tierConfigurations, previousPayload.tierConfigurations)) {
      invalid("payload.tierConfigurations", "Additional Mode tiers are retained by the server. Proposal edits update Signature only.");
    }
    const normalize = sectionKey === "advanced" ? preserveModeConfigurationCompatibility : preserveTypedSpecificationCompatibility;
    const next = normalize(knowledgeModeTierPayload(previousPayload), knowledgeModeTierPayload(payload));
    return { ...next, ...(Object.hasOwn(previousPayload, "tierConfigurations") ? { tierConfigurations: structuredClone(previousPayload.tierConfigurations) } : {}) };
  }
  if (sectionKey === "recommendations") return normalizeRecommendationPayload(payload);
  return structuredClone(payload);
}

async function validateInHouseComponentReferences(mainLineId: string, rows: Row[], session: ClientSession): Promise<void> {
  const components = expandKnowledgeModeTierRows(rows).flatMap((row) => row.sectionKey === "advanced" ? readInHouseComponents(payloadFor(row)) ?? [] : []);
  if (!components.length) return;
  const owner = await AiEstimatorKnowledgeMainLineModel.findById(mainLineId).select({ basketId: 1 }).session(session).lean().exec();
  for (const component of components) {
    const parent = await AiEstimatorKnowledgeBasketModel.exists({ _id: component.basketId, status: { $ne: "archived" } }).session(session);
    if (!parent) invalidKnowledgeReference("In-house component Main Basket");
    if (component.subBasketId === null) {
      if (component.id !== "legacy-in-house" || String(owner?.basketId) !== component.basketId) invalidKnowledgeReference("legacy In-house component Main Basket");
    } else if (!await AiEstimatorKnowledgeSubBasketModel.exists({ _id: component.subBasketId, basketId: component.basketId, status: { $ne: "archived" } }).session(session)) {
      invalidKnowledgeReference("In-house component Sub Basket");
    }
  }
}
