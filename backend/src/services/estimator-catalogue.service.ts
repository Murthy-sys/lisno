import { readEstimatePmcPricing, type EstimatePmcPricing } from "../domain/estimate-pmc-payable.js";
import { isMainLineApplicableToRoom, isRoomCategoryId, type RoomCategoryId } from "../domain/estimate-room-options.js";
import { readInHouseUsagePolicy, type InHouseUsagePolicy } from "../domain/in-house-usage-policy.js";
import { resolveEstimateDimensionRule, type EstimateDimensionRule } from "../domain/estimate-dimensions.js";
import { KNOWLEDGE_MODE_TIERS, isKnowledgeModeTier, knowledgeModeConfigurationPayloads, projectKnowledgeModeTierSection, type KnowledgeModeTier } from "../domain/ai-estimator-knowledge-mode-tiers.js";
import { configuredKnowledgeBasePriceAvailability, hasConfiguredBasePriceForMode, type EstimationBasePriceAvailability } from "../domain/estimation-base-price-visibility.js";
import { lockInHouseComponentReferences } from "./ai-estimator-knowledge-in-house-components.service.js";
import { readInHouseComponents, inHouseComponentBaseRate } from "../domain/ai-estimator-knowledge-in-house-components.js";
import { normalizeDesignRules, validateDesignRules, designRulesDigest, designRuleEstimateNotes, type DesignRules } from "../domain/main-line-design-rules.js";
import { projectEstimatorTierDetails, type EstimatorCatalogueTierDetails } from "../domain/estimator-tier-details.js";
import { projectEstimatorTierDescription } from "../domain/estimator-tier-description.js";
import type mongoose from "mongoose";

import { readEstimateProfitPricing, type EstimateProfitPricing, estimateModeSellingRatesPaise, type EstimateModeBaseRatesPaise, type EstimatePricingMode } from "../domain/estimate-mode-pricing.js";

import { selectCurrentMainLineRevision } from "../domain/ai-estimator-knowledge-current-revision.js";
import { normalizeKnowledgeBudgetAlterationTarget } from "../domain/ai-estimator-knowledge-recommendation.js";
import { ApiError } from "../middleware/errors.js";
import { AiEstimatorKnowledgeBasketModel } from "../models/AiEstimatorKnowledgeBasket.js";
import { AiEstimatorKnowledgeMainLineModel } from "../models/AiEstimatorKnowledgeMainLine.js";
import { AiEstimatorKnowledgeRevisionModel } from "../models/AiEstimatorKnowledgeRevision.js";
import { AiEstimatorKnowledgeSectionModel } from "../models/AiEstimatorKnowledgeSection.js";
import { AiEstimatorKnowledgeSubBasketModel } from "../models/AiEstimatorKnowledgeSubBasket.js";
import { AiEstimatorKnowledgeUomModel } from "../models/AiEstimatorKnowledgeUom.js";
import { UserModel } from "../models/User.js";
import type { PublicUser } from "./auth.service.js";

export interface EstimatorCatalogueTierPricing {
  pmcPricing?: EstimatePmcPricing;
  profitPricing?: EstimateProfitPricing;
  /** Internal selection authority. Never serialize this member to an estimator. */
  inHousePolicy?: InHouseUsagePolicy;
  inHouseUsage?: "estimator" | "execution" | null;
  inHousePricingState?: "ready" | "incomplete" | "invalid";
  /** PMC is a vendor base rate. The other modes expose profit per unit. */
  modeBaseRatesPaise: EstimateModeBaseRatesPaise;
  inHouseComponents?: Array<{ id: string; basketId: string; subBasketId: string | null;
    basketName: string; subBasketName: string | null; baseRatePaise: number | null; unavailableReason?: string | null }>;
}

export interface EstimatorCatalogueLine {
  pmcPricing?: EstimatePmcPricing;
  profitPricing?: EstimateProfitPricing;
  id: string;
  mainLineId: string;
  basketId: string;
  subBasketId: string | null;
  itemType: "main_line" | "temporary";
  clientVisible: boolean;
  /** Discovery metadata only; non-default sources remain available to explicit selection and saved estimates. */
  showByDefault: boolean;
  applicableRoomCategories?: RoomCategoryId[];
  /** Current saved base presence across all four Configuration scopes; discovery only. */
  hasConfiguredBasePrice: boolean;
  /** Validated positive bases for each exact current Configuration scope and method. */
  basePriceAvailability: EstimationBasePriceAvailability;
  dimensionsMandatory: boolean;
  dimensionRule: EstimateDimensionRule | null;
  name: string;
  displayOrder: number;
  designRules: DesignRules;
  designRulesDigest: string;
  estimateNotes: string[];
  revisionId: string;
  itemStatus: "draft" | "active" | "inactive";
  revisionStatus: "draft" | "active";
  itemVersion: number;
  revisionVersion: number;
  applicableTiers: KnowledgeModeTier[];
  tierPricing: Partial<Record<KnowledgeModeTier, EstimatorCatalogueTierPricing>>;
  /** Current display metadata only; never part of an estimate's saved pricing snapshot. */
  tierDetails?: Partial<Record<KnowledgeModeTier, EstimatorCatalogueTierDetails | null>>;
  /** Selected-tier saved wording only; no Mode fallback or generated configuration clauses. */
  tierDescriptions?: Partial<Record<KnowledgeModeTier, string | null>>;
  inHouseComponents?: EstimatorCatalogueTierPricing["inHouseComponents"];
  inHousePolicy?: InHouseUsagePolicy;
  inHouseUsage?: "estimator" | "execution" | null;
  inHousePricingState?: "ready" | "incomplete" | "invalid";
  /** Legacy wire name: combined/split In-house selling rate; component-priced lines remain null. */
  inHouseBaseRatePaise: number | null;
  modeBaseRatesPaise: EstimateModeBaseRatesPaise;
  uom: { id: string; code: string; name: string; decimalScale: number };
}

/** An explicit missing/deselected tier never borrows Signature settings. */
export function estimatorCatalogueTierPricing(
  line: Pick<EstimatorCatalogueLine, "modeBaseRatesPaise" | "inHouseComponents"> & Partial<Pick<EstimatorCatalogueLine, "applicableTiers" | "tierPricing">>,
  modeTier: unknown = "signature"
): EstimatorCatalogueTierPricing | null {
  if (!isKnowledgeModeTier(modeTier)) return null;
  if (line.applicableTiers === undefined && line.tierPricing === undefined) return modeTier === "signature"
    ? { modeBaseRatesPaise: line.modeBaseRatesPaise, ...(line.inHouseComponents === undefined ? {} : { inHouseComponents: line.inHouseComponents }) } : null;
  return line.applicableTiers?.includes(modeTier) ? line.tierPricing?.[modeTier] ?? null : null;
}

export interface EstimatorCatalogueSubBasket {
  id: string;
  basketId: string;
  name: string;
  displayOrder: number;
  mainLines: EstimatorCatalogueLine[];
  temporaryItems: EstimatorCatalogueLine[];
}

export interface EstimatorCatalogueBasket {
  id: string;
  name: string;
  description: string | null;
  displayOrder: number;
  subBaskets: EstimatorCatalogueSubBasket[];
  directTemporaryItems: EstimatorCatalogueLine[];
}

type ResolvedEstimatorCatalogueLine = {
  line: EstimatorCatalogueLine;
  mainBasketName: string;
  subBasketName: string | null;
};

const order = (left: { displayOrder: number; id: string }, right: { displayOrder: number; id: string }) =>
  left.displayOrder - right.displayOrder || left.id.localeCompare(right.id);

type RecommendationRule = {
  id: string;
  requirement: "must" | "can";
  reason: string;
  targetKind: "main_line" | "sub_basket";
  targetBasketId: string;
  targetSubBasketId: string | null;
  targetMainLineId: string | null;
  available: boolean;
  completionRequired: boolean;
  targetRevisionId: string | null;
  targetRevisionVersion: number | null;
  targetItemVersion: number | null;
  children?: { mainLineId: string; available: true; completionRequired: boolean;
    revisionId: string; revisionVersion: number; itemVersion: number }[];
  unavailableChildCount?: number;
  targetDisplay?: { name: string; unavailableReason?: "price_not_configured" | "configuration_incomplete" };
};

type SavedRecommendationRule = Omit<RecommendationRule,
  "available" | "completionRequired" | "targetRevisionId" | "targetRevisionVersion" | "targetItemVersion" |
  "children" | "unavailableChildCount" | "targetDisplay"> & { targetType: "catalog" | "temporary" | null };

type RecommendationGuidance = { id: string; name: string; reason: string };

export interface EstimatorCatalogueRecommendationSource {
  mainLineId: string;
  available: boolean;
  revisionId: string | null;
  revisionVersion: number | null;
  itemVersion: number | null;
  rules: RecommendationRule[];
  guidance: RecommendationGuidance[];
}

/** Internal Sales catalogue includes the PMC inputs needed for a quantity-specific estimate preview. */
export async function listEstimatorCatalogue(
  actor: PublicUser,
  pagination: { limit: number; offset: number },
  includeReadyNonActive = false
) {
  await assertCatalogueReadActor(actor);

  const [baskets, total] = await Promise.all([
    AiEstimatorKnowledgeBasketModel.find({ status: "active" })
      .select({ _id: 1, name: 1, description: 1, displayOrder: 1 })
      .sort({ displayOrder: 1, _id: 1 })
      .skip(pagination.offset).limit(pagination.limit).lean().exec(),
    AiEstimatorKnowledgeBasketModel.countDocuments({ status: "active" }).exec()
  ]);
  const basketIds = baskets.map((basket) => String(basket._id));
  const [subBaskets, rawLines] = basketIds.length === 0 ? [[], []] : await Promise.all([
    AiEstimatorKnowledgeSubBasketModel.find({ basketId: { $in: basketIds } })
      .select({ _id: 1, basketId: 1, name: 1, displayOrder: 1 }).lean().exec(),
    AiEstimatorKnowledgeMainLineModel.find({
      basketId: { $in: basketIds },
      status: includeReadyNonActive ? { $in: ["active", "draft", "inactive"] } : "active"
    })
      .select({ _id: 1, basketId: 1, subBasketId: 1, name: 1, displayOrder: 1, itemType: 1,
        status: 1, version: 1, activeRevisionId: 1, draftRevisionId: 1 })
      .lean().exec()
  ]);
  const projected = await projectLines(rawLines);
  const children = new Map<string, EstimatorCatalogueSubBasket>();
  for (const subBasket of subBaskets) {
    const id = String(subBasket._id);
    children.set(id, {
      id, basketId: String(subBasket.basketId), name: String(subBasket.name),
      displayOrder: Number(subBasket.displayOrder), mainLines: [], temporaryItems: []
    });
  }
  const directTemporaryItems = new Map<string, EstimatorCatalogueLine[]>();
  let ineligibleLineCount = 0;
  for (const rawLine of rawLines) {
    const id = String(rawLine._id);
    const child = rawLine.subBasketId ? children.get(String(rawLine.subBasketId)) : undefined;
    const internalLine = projected.get(id);
    const line = internalLine ? presentEstimatorCatalogueLine(internalLine) : undefined;
    if (!line || (line.subBasketId !== null && (!child || child.basketId !== line.basketId))) {
      ineligibleLineCount += 1;
      continue;
    }
    if (line.subBasketId === null) {
      const direct = directTemporaryItems.get(line.basketId) ?? [];
      direct.push(line);
      directTemporaryItems.set(line.basketId, direct);
    } else if (line.itemType === "temporary") {
      child!.temporaryItems.push(line);
    } else {
      child!.mainLines.push(line);
    }
  }
  for (const child of children.values()) {
    child.mainLines.sort(order);
    child.temporaryItems.sort(order);
  }
  const items = baskets.map((basket): EstimatorCatalogueBasket => ({
    id: String(basket._id), name: String(basket.name), displayOrder: Number(basket.displayOrder),
    description: typeof basket.description === "string" ? basket.description : null,
    subBaskets: [...children.values()].filter((child) => child.basketId === String(basket._id)).sort(order),
    directTemporaryItems: (directTemporaryItems.get(String(basket._id)) ?? []).sort(order)
  }));
  return {
    items,
    pagination: { ...pagination, total, hasMore: pagination.offset + items.length < total },
    ineligibleLineCount
  };
}

/** Return only selected source relationships, using the catalogue's exact revision and eligibility policy. */
export async function listEstimatorCatalogueRecommendations(
  actor: PublicUser,
  mainLineIds: readonly string[],
  includeReadyNonActive = false
): Promise<{ sources: EstimatorCatalogueRecommendationSource[] }> {
  await assertCatalogueReadActor(actor);
  const { sources } = await readEstimatorCatalogueRecommendations(mainLineIds, includeReadyNonActive);
  return { sources };
}

/** Internal reader. Callers must establish their own scoped authority before invoking it. */
export async function readEstimatorCatalogueRecommendations(
  mainLineIds: readonly string[], includeReadyNonActive = false, session?: mongoose.ClientSession,
  selectedMainLineIds: readonly string[] = mainLineIds,
  targetPricingMode: EstimatePricingMode | "any" = "sub_vendor"
): Promise<{ sources: EstimatorCatalogueRecommendationSource[]; unpricedTargetMainLineIds: string[] }> {
  const selectedIds = new Set(selectedMainLineIds);
  const sourceRaw = await AiEstimatorKnowledgeMainLineModel.find({
    _id: { $in: mainLineIds },
    status: includeReadyNonActive ? { $in: ["active", "draft", "inactive"] } : "active"
  }).select({ _id: 1, basketId: 1, subBasketId: 1, name: 1, displayOrder: 1,
    itemType: 1, status: 1, version: 1, activeRevisionId: 1, draftRevisionId: 1 }).session(session ?? null).lean().exec();
  const sources = await eligibleCatalogueLines(sourceRaw, session);
  const revisions = [...new Set([...sources.values()].map((line) => line.revisionId))];
  const sections = revisions.length === 0 ? [] : await AiEstimatorKnowledgeSectionModel.find({
    revisionId: { $in: revisions }, sectionKey: "recommendations"
  }).select({ revisionId: 1, mainLineId: 1, applicability: 1, payload: 1 }).session(session ?? null).lean().exec();
  const sectionByRevision = new Map(sections.map((section) => [String(section.revisionId), section]));
  const rulesBySource = new Map<string, SavedRecommendationRule[]>();
  const guidanceBySource = new Map<string, RecommendationGuidance[]>();
  for (const [id, line] of sources) {
    const section = sectionByRevision.get(line.revisionId);
    if (!section || String(section.mainLineId) !== id || section.applicability !== "configured") continue;
    const payload = asObject(section.payload);
    rulesBySource.set(id, Array.isArray(payload?.budgetAlterations)
      ? payload.budgetAlterations.flatMap(parseAddedRecommendationRule) : []);
    guidanceBySource.set(id, Array.isArray(payload?.recommendations)
      ? payload.recommendations.flatMap(parseRecommendationGuidance) : []);
  }
  const allRules = [...rulesBySource.values()].flat();
  const directIds = [...new Set(allRules.flatMap((rule) => rule.targetMainLineId ? [rule.targetMainLineId] : []))];
  const groupIds = [...new Set(allRules.flatMap((rule) => rule.targetKind === "sub_basket" && rule.targetSubBasketId
    ? [rule.targetSubBasketId] : []))];
  const groupBasketIds = [...new Set(allRules.flatMap((rule) => rule.targetKind === "sub_basket"
    ? [rule.targetBasketId] : []))];
  const groupIdSet = new Set(groupIds);
  const directRaw = await (
    directIds.length
      ? AiEstimatorKnowledgeMainLineModel.find({ _id: { $in: directIds } })
        .select({ _id: 1, basketId: 1, subBasketId: 1, name: 1, displayOrder: 1,
          itemType: 1, status: 1, version: 1, activeRevisionId: 1, draftRevisionId: 1 }).session(session ?? null).lean().exec()
      : Promise.resolve([]));
  const groupRaw = await (
    groupIds.length
      ? AiEstimatorKnowledgeMainLineModel.find({
          basketId: { $in: groupBasketIds }, subBasketId: { $in: groupIds }
        }).select({ _id: 1, basketId: 1, subBasketId: 1, name: 1, displayOrder: 1,
          itemType: 1, status: 1, version: 1, activeRevisionId: 1, draftRevisionId: 1 }).session(session ?? null).lean().exec()
      : Promise.resolve([]));
  const groupSubBaskets = await (
    groupIds.length
      ? AiEstimatorKnowledgeSubBasketModel.find({ _id: { $in: groupIds } })
          .select({ _id: 1, basketId: 1, name: 1 }).session(session ?? null).lean().exec()
      : Promise.resolve([]));
  const displayBaskets = await (groupBasketIds.length
    ? AiEstimatorKnowledgeBasketModel.find({ _id: { $in: groupBasketIds }, status: "active" })
        .select({ _id: 1 }).session(session ?? null).lean().exec()
    : Promise.resolve([]));
  const displayBasketIds = new Set(displayBaskets.map(basket => String(basket._id)));
  const targetRaw = [...new Map([...directRaw, ...groupRaw].map((line) => [String(line._id), line])).values()];
  const eligibleTargets = await eligibleCatalogueLines(targetRaw.filter((line) =>
    line.status === "active" || (includeReadyNonActive && (line.status === "draft" || line.status === "inactive"))), session);
  const groupById = new Map(groupSubBaskets.map((group) => [String(group._id), group]));
  const rawChildrenByGroup = new Map<string, typeof targetRaw>();
  for (const raw of groupRaw) {
    const groupId = raw.subBasketId == null ? null : String(raw.subBasketId);
    if (!groupId || !groupIdSet.has(groupId) ||
      String(raw.basketId) !== String(groupById.get(groupId)?.basketId)) continue;
    const children = rawChildrenByGroup.get(groupId) ?? [];
    children.push(raw);
    rawChildrenByGroup.set(groupId, children);
  }
  const targetHasBase = (target: EstimatorCatalogueLine) => targetPricingMode === "any" ? target.hasConfiguredBasePrice
    : hasConfiguredBasePriceForMode(target.basePriceAvailability, targetPricingMode);
  return { unpricedTargetMainLineIds: [...eligibleTargets.values()].filter(target => !targetHasBase(target)).map(target => target.mainLineId),
    sources: mainLineIds.map((mainLineId) => {
    const source = sources.get(mainLineId);
    if (!source) return { mainLineId, available: false, revisionId: null, revisionVersion: null,
      itemVersion: null, rules: [], guidance: [] };
    return {
      mainLineId, available: true, revisionId: source.revisionId,
      revisionVersion: source.revisionVersion, itemVersion: source.itemVersion,
      rules: (rulesBySource.get(mainLineId) ?? []).map((rule): RecommendationRule => {
        if (rule.targetKind === "main_line") {
          const target = eligibleTargets.get(rule.targetMainLineId!);
          const available = Boolean(target && (targetHasBase(target) || selectedIds.has(target.mainLineId)) && target.basketId === rule.targetBasketId &&
            target.subBasketId === rule.targetSubBasketId &&
            (target.itemType === "temporary" ? "temporary" : "catalog") === rule.targetType);
          const targetDisplay = !available && target && target.basketId === rule.targetBasketId &&
            target.subBasketId === rule.targetSubBasketId &&
            (target.itemType === "temporary" ? "temporary" : "catalog") === rule.targetType &&
            typeof target.name === "string" && target.name.trim()
            ? { name: target.name, unavailableReason: "price_not_configured" as const } : undefined;
          return { ...withoutTargetType(rule), available,
            ...(targetDisplay ? { targetDisplay } : {}),
            completionRequired: available && target?.itemType === "temporary",
            targetRevisionId: available ? target!.revisionId : null,
            targetRevisionVersion: available ? target!.revisionVersion : null,
            targetItemVersion: available ? target!.itemVersion : null };
        }
        const groupId = rule.targetSubBasketId!;
        const group = groupById.get(groupId);
        if (!group || String(group.basketId) !== rule.targetBasketId) {
          return { ...withoutTargetType(rule), available: false, completionRequired: true,
            targetRevisionId: null, targetRevisionVersion: null, targetItemVersion: null,
            children: [], unavailableChildCount: 0 };
        }
        const rawChildren = rawChildrenByGroup.get(groupId) ?? [];
        const children = rawChildren.flatMap((raw) => {
          const child = eligibleTargets.get(String(raw._id));
          return child && (targetHasBase(child) || selectedIds.has(child.mainLineId)) &&
            child.basketId === rule.targetBasketId && child.subBasketId === groupId
            ? [{ mainLineId: child.mainLineId, available: true as const,
                completionRequired: child.itemType === "temporary", revisionId: child.revisionId,
                revisionVersion: child.revisionVersion, itemVersion: child.itemVersion }] : [];
        }).sort((left, right) => {
          const first = eligibleTargets.get(left.mainLineId)!;
          const second = eligibleTargets.get(right.mainLineId)!;
          return order(first, second);
        });
        const unavailableChildCount = rawChildren.length - children.length;
        const childIds = new Set(children.map(child => child.mainLineId));
        const omittedChildren = rawChildren.filter(child => !childIds.has(String(child._id)));
        const priceOnlyGap = omittedChildren.length > 0 && omittedChildren.every(raw => {
          const child = eligibleTargets.get(String(raw._id));
          return child && child.basketId === rule.targetBasketId && child.subBasketId === groupId && !targetHasBase(child);
        });
        const targetDisplay = (children.length === 0 || unavailableChildCount > 0) &&
          displayBasketIds.has(rule.targetBasketId) && typeof group.name === "string" && group.name.trim()
          ? { name: group.name, unavailableReason: priceOnlyGap ? "price_not_configured" as const : "configuration_incomplete" as const }
          : undefined;
        return { ...withoutTargetType(rule), available: children.length > 0,
          ...(targetDisplay ? { targetDisplay } : {}),
          completionRequired: children.length === 0 || unavailableChildCount > 0 ||
            children.some((child) => child.completionRequired),
          targetRevisionId: null, targetRevisionVersion: null, targetItemVersion: null,
          children, unavailableChildCount };
      }),
      guidance: guidanceBySource.get(mainLineId) ?? []
    };
  }) };
}

async function assertCatalogueReadActor(actor: PublicUser): Promise<void> {
  if (actor.role !== "estimator_sales" && actor.role !== "designer" && actor.role !== "super_admin") {
    throw new ApiError(403, "FORBIDDEN", "You are not authorized to read the estimator catalogue.");
  }
  const activeActor = await UserModel.exists({ _id: actor.id, role: actor.role, active: true, deletedAt: null });
  if (!activeActor) throw new ApiError(403, "FORBIDDEN", "Your account is no longer active.");
}

async function eligibleCatalogueLines(rawLines: Parameters<typeof projectLines>[0], session?: mongoose.ClientSession): Promise<Map<string, EstimatorCatalogueLine>> {
  if (rawLines.length === 0) return new Map();
  const basketIds = [...new Set(rawLines.map((line) => String(line.basketId)))];
  const subBasketIds = [...new Set(rawLines.flatMap((line) => line.subBasketId ? [String(line.subBasketId)] : []))];
  const baskets = await AiEstimatorKnowledgeBasketModel.find({ _id: { $in: basketIds }, status: "active" })
    .select({ _id: 1 }).session(session ?? null).lean().exec();
  const subBaskets = await AiEstimatorKnowledgeSubBasketModel.find({ _id: { $in: subBasketIds } })
    .select({ _id: 1, basketId: 1 }).session(session ?? null).lean().exec();
  const projected = await projectLines(rawLines, session);
  const activeBasketIds = new Set(baskets.map((basket) => String(basket._id)));
  const subBasketById = new Map(subBaskets.map((subBasket) => [String(subBasket._id), String(subBasket.basketId)]));
  for (const [id, line] of projected) {
    if (!activeBasketIds.has(line.basketId) ||
      (line.subBasketId !== null && subBasketById.get(line.subBasketId) !== line.basketId)) projected.delete(id);
  }
  return projected;
}

function asObject(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

function parseAddedRecommendationRule(value: unknown): SavedRecommendationRule[] {
  const row = asObject(value);
  if (!row || row.active !== true || row.trigger !== "added" || row.action !== "add" ||
    (row.requirement !== "must" && row.requirement !== "can")) return [];
  const target = normalizeKnowledgeBudgetAlterationTarget(row);
  if (!target || typeof row.id !== "string" || !row.id || typeof row.reason !== "string" || !row.reason.trim() ||
    typeof row.targetBasketId !== "string" || !row.targetBasketId) return [];
  if (target.targetKind === "sub_basket") {
    if (typeof row.targetSubBasketId !== "string" || !row.targetSubBasketId || row.targetMainLineId !== null || row.targetType !== null) return [];
    return [{ id: row.id, requirement: row.requirement, reason: row.reason,
      targetKind: "sub_basket", targetBasketId: row.targetBasketId,
      targetSubBasketId: row.targetSubBasketId, targetMainLineId: null, targetType: null }];
  }
  if (typeof row.targetMainLineId !== "string" || !row.targetMainLineId ||
    (row.targetSubBasketId !== null && typeof row.targetSubBasketId !== "string") ||
    (row.targetType !== "catalog" && row.targetType !== "temporary")) return [];
  return [{ id: row.id, requirement: row.requirement, reason: row.reason,
    targetKind: "main_line", targetBasketId: row.targetBasketId,
    targetSubBasketId: row.targetSubBasketId, targetMainLineId: row.targetMainLineId,
    targetType: row.targetType }];
}

function parseRecommendationGuidance(value: unknown): RecommendationGuidance[] {
  const row = asObject(value);
  return row?.active === true && typeof row.id === "string" && row.id &&
    typeof row.name === "string" && row.name.trim()
    ? [{ id: row.id, name: row.name, reason: typeof row.reason === "string" ? row.reason : "" }] : [];
}

function withoutTargetType(rule: SavedRecommendationRule): Omit<RecommendationRule,
  "available" | "completionRequired" | "targetRevisionId" | "targetRevisionVersion" |
  "targetItemVersion" | "children" | "unavailableChildCount"> {
  const { targetType: _targetType, ...projected } = rule;
  return projected;
}

export function applicableRowsForEstimateSubmission<T extends { mainLineId?: unknown; roomId?: unknown; included?: unknown }>(
  rows: readonly T[],
  rooms: unknown,
  current: ReadonlyMap<string, ResolvedEstimatorCatalogueLine>
): T[] {
  const savedRooms: Array<{ id: string; typeId?: string }> = Array.isArray(rooms) ? rooms : [];
  const roomTypes = new Map(savedRooms.map(room => [room.id, room.typeId]));
  return rows.filter(line => {
    const source = current.get(String(line.mainLineId));
    if (!source || isMainLineApplicableToRoom(source.line.applicableRoomCategories, roomTypes.get(String(line.roomId)))) return true;
    if (line.included !== false) throw new ApiError(409, "ESTIMATE_ROOM_NOT_APPLICABLE",
      "Remove Main Lines that no longer apply to their room before continuing.");
    return false;
  });
}

/** Resolve current Configuration values for Main Lines on reads and estimate saves. */
export async function resolveEstimatorCatalogueLines(
  mainLineIds: readonly string[],
  session?: mongoose.ClientSession
): Promise<Map<string, ResolvedEstimatorCatalogueLine>> {
  if (mainLineIds.length === 0) return new Map();
  const rawLineQuery = AiEstimatorKnowledgeMainLineModel.find({
    _id: { $in: [...new Set(mainLineIds)] }, status: { $in: ["active", "draft", "inactive"] }
  }).select({ _id: 1, basketId: 1, subBasketId: 1, name: 1, displayOrder: 1, itemType: 1,
    status: 1, version: 1, activeRevisionId: 1, draftRevisionId: 1 });
  if (session) rawLineQuery.session(session);
  const rawLines = await rawLineQuery.lean().exec();
  const basketIds = [...new Set(rawLines.map((line) => String(line.basketId)))];
  const subBasketIds = [...new Set(rawLines.filter((line) => line.subBasketId).map((line) => String(line.subBasketId)))];
  const basketQuery = AiEstimatorKnowledgeBasketModel.find({ _id: { $in: basketIds }, status: "active" })
    .select({ _id: 1, name: 1 });
  const subBasketQuery = AiEstimatorKnowledgeSubBasketModel.find({ _id: { $in: subBasketIds } })
    .select({ _id: 1, basketId: 1, name: 1 });
  if (session) { basketQuery.session(session); subBasketQuery.session(session); }
  const baskets = await basketQuery.lean().exec();
  const subBaskets = await subBasketQuery.lean().exec();
  const lines = await projectLines(rawLines, session);
  const basketById = new Map(baskets.map((basket) => [String(basket._id), String(basket.name)]));
  const subBasketById = new Map(subBaskets.map((subBasket) => [String(subBasket._id), subBasket]));
  const resolved = new Map<string, ResolvedEstimatorCatalogueLine>();
  for (const [id, line] of lines) {
    const mainBasketName = basketById.get(line.basketId);
    if (!mainBasketName) continue;
    if (line.subBasketId === null) {
      if (line.itemType === "temporary") resolved.set(id, { line, mainBasketName, subBasketName: null });
      continue;
    }
    const child = subBasketById.get(line.subBasketId);
    if (!child || String(child.basketId) !== line.basketId) continue;
    resolved.set(id, { line, mainBasketName, subBasketName: String(child.name) });
  }
  return resolved;
}

export interface CurrentMainLineDesignRules {
  mainLineId: string;
  name: string;
  itemVersion: number;
  revisionId: string;
  revisionVersion: number;
  designRules: DesignRules;
  designRulesDigest: string;
}

function currentDesignRulesPayload(section: { applicability?: unknown; payload?: unknown }): unknown {
  // Historical unconfigured placeholders may omit the otherwise empty payload.
  return section.applicability === "not_configured" && section.payload === undefined ? {} : section.payload;
}

/** Workflow obligations resolve independently of pricing/UOM readiness. */
export async function resolveCurrentMainLineDesignRules(
  mainLineIds: readonly string[], session?: mongoose.ClientSession
): Promise<Map<string, CurrentMainLineDesignRules>> {
  const result = new Map<string, CurrentMainLineDesignRules>();
  if (!mainLineIds.length) return result;
  const lineQuery = AiEstimatorKnowledgeMainLineModel.find({ _id: { $in: [...new Set(mainLineIds)] } })
    .select({ _id: 1, name: 1, status: 1, version: 1, activeRevisionId: 1, draftRevisionId: 1 });
  if (session) lineQuery.session(session);
  const lines = await lineQuery.lean().exec();
  const revisionIds = lines.flatMap((line) => { const source = selectCurrentMainLineRevision(line); return source ? [source.id] : []; });
  const revisionQuery = AiEstimatorKnowledgeRevisionModel.find({ _id: { $in: revisionIds } })
    .select({ _id: 1, mainLineId: 1, version: 1, status: 1 });
  const sectionQuery = AiEstimatorKnowledgeSectionModel.find({ revisionId: { $in: revisionIds }, sectionKey: "design" })
    .select({ revisionId: 1, mainLineId: 1, applicability: 1, payload: 1 });
  if (session) { revisionQuery.session(session); sectionQuery.session(session); }
  const revisions = await revisionQuery.lean().exec();
  const sections = await sectionQuery.lean().exec();
  const revisionById = new Map(revisions.map((row) => [String(row._id), row]));
  const sectionByRevisionId = new Map(sections.map((row) => [String(row.revisionId), row]));
  for (const line of lines) {
    const id = String(line._id);
    const source = selectCurrentMainLineRevision(line);
    const revision = source ? revisionById.get(source.id) : undefined;
    const design = source ? sectionByRevisionId.get(source.id) : undefined;
    const designPayload = design ? currentDesignRulesPayload(design) : undefined;
    if (!source || !revision || String(revision.mainLineId) !== id || revision.status !== source.status ||
      !Number.isSafeInteger(revision.version) || revision.version < 1 ||
      !Number.isSafeInteger(line.version) || line.version < 1 ||
      design && (String(design.mainLineId) !== id || validateDesignRules(designPayload).length)) {
      throw new ApiError(409, "ESTIMATE_DESIGN_RULES_UNAVAILABLE", "Current Main Line Design rules need correction before continuing.");
    }
    const rules = normalizeDesignRules(designPayload);
    result.set(id, { mainLineId: id, name: String(line.name), itemVersion: Number(line.version),
      revisionId: source.id, revisionVersion: Number(revision.version), designRules: rules, designRulesDigest: designRulesDigest(rules) });
  }
  return result;
}

async function projectLines(
  rawLines: readonly {
    _id: unknown; basketId: unknown; subBasketId?: unknown; name: unknown;
    displayOrder: unknown; itemType?: unknown; status?: unknown; version?: unknown;
    activeRevisionId?: unknown; draftRevisionId?: unknown;
  }[],
  session?: mongoose.ClientSession
): Promise<Map<string, EstimatorCatalogueLine>> {
  const candidates = rawLines.filter((line) => {
    if (!selectCurrentMainLineRevision(line) || !Number.isSafeInteger(line.version) || Number(line.version) < 1) return false;
    const realSubBasket = typeof line.subBasketId === "string" && line.subBasketId.length > 0;
    if (line.itemType === "temporary") return line.subBasketId == null || realSubBasket;
    return (line.itemType == null || line.itemType === "main_line") && realSubBasket;
  });
  if (candidates.length === 0) return new Map();
  const revisionIds = [...new Set(candidates.map((line) => selectCurrentMainLineRevision(line)!.id))];
  const revisionQuery = AiEstimatorKnowledgeRevisionModel.find({ _id: { $in: revisionIds } })
    .select({ _id: 1, mainLineId: 1, status: 1, version: 1, completeness: 1, category: 1 });
  const overviewQuery = AiEstimatorKnowledgeSectionModel.find({
    revisionId: { $in: revisionIds }, sectionKey: "overview"
  }).select({ revisionId: 1, mainLineId: 1, payload: 1 });
  const advancedQuery = AiEstimatorKnowledgeSectionModel.find({
    revisionId: { $in: revisionIds }, sectionKey: "advanced"
  }).select({ revisionId: 1, mainLineId: 1, sectionKey: 1, applicability: 1, payload: 1 });
  const pricingQuery = AiEstimatorKnowledgeSectionModel.find({ revisionId: { $in: revisionIds }, sectionKey: "pricing" })
    .select({ revisionId: 1, mainLineId: 1, sectionKey: 1, applicability: 1,
      "payload.specifications": 1, "payload.brands": 1, "payload.tierConfigurations": 1 });
  const designQuery = AiEstimatorKnowledgeSectionModel.find({ revisionId: { $in: revisionIds }, sectionKey: "design" })
    .select({ revisionId: 1, mainLineId: 1, applicability: 1, payload: 1 });
  if (session) { revisionQuery.session(session); overviewQuery.session(session); advancedQuery.session(session); pricingQuery.session(session); designQuery.session(session); }
  // Keep reads sequential when this resolver runs inside an estimate-save transaction.
  const revisions = await revisionQuery.lean().exec();
  const overviews = await overviewQuery.lean().exec();
  const advancedSections = await advancedQuery.lean().exec();
  const pricingSections = await pricingQuery.lean().exec();
  const designSections = await designQuery.lean().exec();
  const componentRows = advancedSections.flatMap(section => knowledgeModeConfigurationPayloads(section.payload).flatMap(scope => readInHouseComponents(scope.payload) ?? []));
  const componentBasketQuery = AiEstimatorKnowledgeBasketModel.find({ _id: { $in: [...new Set(componentRows.map((row) => row.basketId))] }, status: "active" }).select({ _id: 1, name: 1 });
  const componentSubBasketQuery = AiEstimatorKnowledgeSubBasketModel.find({ _id: { $in: [...new Set(componentRows.flatMap((row) => row.subBasketId ? [row.subBasketId] : []))] }, status: { $ne: "archived" } }).select({ _id: 1, basketId: 1, name: 1 });
  if (session) { componentBasketQuery.session(session); componentSubBasketQuery.session(session); }
  const componentBaskets = new Map((await componentBasketQuery.lean().exec()).map((row) => [String(row._id), row]));
  const componentSubBaskets = new Map((await componentSubBasketQuery.lean().exec()).map((row) => [String(row._id), row]));
  const advancedByRevision = new Map(advancedSections.map(section => [String(section.revisionId), section]));
  const pricingByRevision = new Map(pricingSections.map(section => [String(section.revisionId), section]));
  const designByRevision = new Map(designSections.map((section) => [String(section.revisionId), section]));
  const revisionById = new Map(revisions.map((revision) => [String(revision._id), revision]));
  const uomIdByRevision = new Map<string, string>();
  const clientVisibilityByRevision = new Map<string, boolean>();
  const showByDefaultByRevision = new Map<string, boolean>();
  const roomCategoriesByRevision = new Map<string, RoomCategoryId[]>();
  const dimensionsMandatoryByRevision = new Map<string, boolean>();
  const applicableTiersByRevision = new Map<string, KnowledgeModeTier[]>();
  for (const overview of overviews) {
    const revisionId = String(overview.revisionId);
    const payload = overview.payload as Record<string, unknown> | null;
    if (String(revisionById.get(revisionId)?.mainLineId) !== String(overview.mainLineId) ||
        typeof payload?.uomId !== "string" || !payload.uomId) continue;
    const categories = payload.applicableRoomCategories;
    // Invalid stored restrictions cannot safely be projected as unrestricted.
    if (categories !== undefined && (!Array.isArray(categories) || !categories.every(isRoomCategoryId) ||
      new Set(categories).size !== categories.length)) continue;
    roomCategoriesByRevision.set(revisionId, categories ?? []);
    uomIdByRevision.set(revisionId, payload.uomId);
    clientVisibilityByRevision.set(revisionId, payload.clientVisible !== false);
    showByDefaultByRevision.set(revisionId, payload.showByDefault === true);
    dimensionsMandatoryByRevision.set(revisionId, payload.dimensionsMandatory === true);
    applicableTiersByRevision.set(revisionId, !Object.hasOwn(payload, "applicableTiers") ? ["signature"]
      : Array.isArray(payload.applicableTiers) ? KNOWLEDGE_MODE_TIERS.filter(tier => (payload.applicableTiers as unknown[]).includes(tier)) : []);
  }
  const uomQuery = AiEstimatorKnowledgeUomModel.find({
    _id: { $in: [...new Set(uomIdByRevision.values())] }, status: { $in: ["active", "inactive"] }
  }).select({ _id: 1, code: 1, name: 1, decimalScale: 1 });
  if (session) uomQuery.session(session);
  const uoms = await uomQuery.lean().exec();
  const uomById = new Map(uoms.map((uom) => [String(uom._id), uom]));
  const projected = new Map<string, EstimatorCatalogueLine>();
  for (const raw of candidates) {
    const id = String(raw._id);
    const source = selectCurrentMainLineRevision(raw)!;
    const revisionId = source.id;
    const revision = revisionById.get(revisionId);
    const uomId = uomIdByRevision.get(revisionId);
    const uom = uomId ? uomById.get(uomId) : undefined;
    const applicableTiers = applicableTiersByRevision.get(revisionId) ?? [];
    const advanced = advancedByRevision.get(revisionId);
    const pricing = pricingByRevision.get(revisionId);
    const sectionConfigured = (section: typeof advanced | undefined, tier: KnowledgeModeTier) => Boolean(section &&
      String(section.mainLineId) === id && projectKnowledgeModeTierSection(section, tier).applicability === "configured");
    const additionalModeReady = applicableTiers.some(tier => tier !== "signature" &&
      (sectionConfigured(advanced, tier) || sectionConfigured(pricing, tier)));
    // Material revisions can retain the Work mode on the same revision. Their
    // stored completeness describes Material rows, so check the Work sections.
    const materialWorkReady = applicableTiers.some(tier => sectionConfigured(advanced, tier) || sectionConfigured(pricing, tier));
    if (String(revision?.mainLineId) !== id || revision?.status !== source.status ||
      !Number.isSafeInteger(revision.version) || Number(revision.version) < 1 ||
      (revision.category === "material" ? !materialWorkReady
        : raw.status !== "active" && !hasReadyOverviewAndMode(revision.completeness, additionalModeReady)) || !uom ||
      typeof uom.code !== "string" || !uom.code ||
      typeof uom.name !== "string" || !uom.name ||
      !Number.isSafeInteger(uom.decimalScale) || Number(uom.decimalScale) < 0 || Number(uom.decimalScale) > 3) continue;
    const design = designByRevision.get(revisionId);
    const designPayload = design ? currentDesignRulesPayload(design) : undefined;
    // Malformed current rules must fail closed, never silently remove obligations.
    if (design && (String(design.mainLineId) !== id || validateDesignRules(designPayload).length > 0)) continue;
    const designRules = normalizeDesignRules(designPayload);
    const componentIsAvailable = (component: { id: string; basketId: string; subBasketId: string | null }) =>
      componentBaskets.has(component.basketId) && (component.subBasketId === null
        ? component.id === "legacy-in-house" && component.basketId === String(raw.basketId)
        : String(componentSubBaskets.get(component.subBasketId)?.basketId) === component.basketId);
    const projectTier = (tier: KnowledgeModeTier): EstimatorCatalogueTierPricing => {
      const section = advanced && String(advanced.mainLineId) === id ? projectKnowledgeModeTierSection(advanced, tier) : undefined;
      const configured = section?.applicability === "configured";
      const components = section ? readInHouseComponents(section.payload) : undefined;
      const policy = readInHouseUsagePolicy(section?.payload);
      const selected = components?.filter(component => policy.componentIds.includes(component.id));
      const inHousePricingState = policy.state === "legacy" ? undefined : policy.state !== "ready" ? policy.state
        : !configured || !selected?.length || selected.length !== policy.componentIds.length || selected.some(component => !componentIsAvailable(component) || !component.labor || !component.material || (inHouseComponentBaseRate(component) ?? 0) <= 0) ? "incomplete" : "ready";
      const pmcPricing = configured ? readEstimatePmcPricing(section!.payload, Number(uom.decimalScale)) : undefined;
      return {
        ...(pmcPricing ? { pmcPricing } : {}),
        ...(policy.state === "legacy" ? {} : { inHousePolicy: policy, inHouseUsage: policy.usage, inHousePricingState }),
        ...(configured ? { profitPricing: readEstimateProfitPricing(section!.payload, Number(uom.decimalScale)) } : {}),
        modeBaseRatesPaise: estimateModeSellingRatesPaise(configured ? section!.payload : null, pmcPricing ?? null, Number(uom.decimalScale)),
        ...(components === undefined && policy.state === "legacy" ? {} : { inHouseComponents: (components ?? []).map(component => {
          const basket = componentBaskets.get(component.basketId);
          const subBasket = component.subBasketId ? componentSubBaskets.get(component.subBasketId) : undefined;
          const available = configured && componentIsAvailable(component);
          return { id: component.id, basketId: component.basketId, subBasketId: component.subBasketId,
            basketName: basket ? String(basket.name) : "Unavailable Main Basket",
            subBasketName: component.subBasketId === null ? null : subBasket ? String(subBasket.name) : "Unavailable Sub Basket",
            baseRatePaise: available ? inHouseComponentBaseRate(component) : null,
            unavailableReason: available ? null : "The component configuration, Main Basket, or Sub Basket is unavailable." };
        }) })
      };
    };
    const signaturePricing = projectTier("signature");
    const tierPricing = Object.fromEntries(applicableTiers.filter(tier => tier === "signature" ||
      sectionConfigured(advanced, tier) || sectionConfigured(pricing, tier)).map(tier => [tier, projectTier(tier)]));
    const tierDetails = Object.fromEntries(applicableTiers.map(tier => [tier,
      pricing && String(pricing.mainLineId) === id && String(pricing.revisionId) === revisionId
        ? projectEstimatorTierDetails(pricing, tier) : null]));
    const tierDescriptions = Object.fromEntries(applicableTiers.map(tier => [tier,
      advanced && String(advanced.mainLineId) === id && String(advanced.revisionId) === revisionId
        ? projectEstimatorTierDescription(advanced, tier, String(raw.name)) : null]));
    const basePriceAvailability = configuredKnowledgeBasePriceAvailability(advanced && String(advanced.mainLineId) === id ? advanced : undefined, componentIsAvailable);
    projected.set(id, {
      designRules, designRulesDigest: designRulesDigest(designRules), estimateNotes: designRuleEstimateNotes(designRules),
      id, mainLineId: id, basketId: String(raw.basketId),
      subBasketId: raw.subBasketId ? String(raw.subBasketId) : null,
      itemType: raw.itemType === "temporary" ? "temporary" : "main_line",
      clientVisible: clientVisibilityByRevision.get(revisionId) ?? true,
      applicableRoomCategories: roomCategoriesByRevision.get(revisionId),
      showByDefault: showByDefaultByRevision.get(revisionId) === true,
      basePriceAvailability,
      hasConfiguredBasePrice: Object.values(basePriceAvailability).some(methods => Object.values(methods).some(Boolean)),
      name: String(raw.name), displayOrder: Number(raw.displayOrder), revisionId,
      itemStatus: raw.status as EstimatorCatalogueLine["itemStatus"],
      revisionStatus: source.status,
      itemVersion: Number(raw.version), revisionVersion: Number(revision.version),
      dimensionsMandatory: dimensionsMandatoryByRevision.get(revisionId) === true,
      dimensionRule: dimensionsMandatoryByRevision.get(revisionId) === true ? resolveEstimateDimensionRule({ ...uom, id: uomId }) : null,
      applicableTiers, tierPricing, tierDetails, tierDescriptions,
      ...signaturePricing,
      inHouseBaseRatePaise: signaturePricing.modeBaseRatesPaise.in_house,
      uom: { id: uomId!, code: String(uom.code), name: String(uom.name), decimalScale: Number(uom.decimalScale) }
    });
  }
  return projected;
}

function hasReadyOverviewAndMode(completeness: unknown, additionalModeReady = false): boolean {
  if (!completeness || typeof completeness !== "object") return false;
  const sections = (completeness as { sections?: unknown }).sections;
  if (!Array.isArray(sections)) return false;
  const complete = new Set(sections.filter((entry): entry is { sectionKey: string; state: string } =>
    entry && typeof entry === "object" && typeof entry.sectionKey === "string" &&
    entry.state === "complete").map((entry) => entry.sectionKey));
  return complete.has("overview") && (complete.has("advanced") || complete.has("pricing") || additionalModeReady);
}

export async function fenceEstimateInHouseComponentReferences(
  lines: readonly { source?: unknown; mainLineId?: unknown; pricingMode?: unknown; modeTier?: unknown; selectedInHouseComponentIds?: unknown }[],
  current: ReadonlyMap<string, ResolvedEstimatorCatalogueLine>, session: mongoose.ClientSession
): Promise<void> {
  const selected = lines.flatMap((line) => {
    if (line.source !== "configuration" || line.pricingMode !== "in_house" || !Array.isArray(line.selectedInHouseComponentIds)) return [];
    const ids = new Set(line.selectedInHouseComponentIds);
    const source = current.get(String(line.mainLineId))?.line;
    return source ? estimatorCatalogueTierPricing(source, line.modeTier ?? "signature")?.inHouseComponents?.filter(component => ids.has(component.id)) ?? [] : [];
  });
  if ((await lockInHouseComponentReferences(selected, session)).size) {
    throw new ApiError(409, "ESTIMATE_COMPONENT_SELECTION_INVALID", "An In-house component's Main Basket or Sub Basket is unavailable. Refresh the catalogue before continuing.");
  }
}

/** Recipient DTO only. Internal callers must use the unprojected catalogue. */
export function presentEstimatorCatalogueLine(line: EstimatorCatalogueLine): EstimatorCatalogueLine {
  const project = (pricing: EstimatorCatalogueTierPricing): EstimatorCatalogueTierPricing => {
    const { inHousePolicy, ...safe } = pricing;
    if (inHousePolicy && inHousePolicy.state !== "legacy") {
      delete safe.inHouseComponents;
      if (safe.profitPricing) safe.profitPricing = { sub_vendor: safe.profitPricing.sub_vendor };
      safe.modeBaseRatesPaise = { ...safe.modeBaseRatesPaise, in_house: null };
    }
    return safe;
  };
  const safe = { ...line, ...project(line), tierPricing: Object.fromEntries(Object.entries(line.tierPricing).map(([tier, pricing]) => [tier, project(pricing)])) };
  delete safe.inHousePolicy;
  if (line.inHousePolicy && line.inHousePolicy.state !== "legacy") { delete safe.inHouseComponents; safe.inHouseBaseRatePaise = null; }
  return safe;
}
