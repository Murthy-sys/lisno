import { isMainLineApplicableToRoom } from "../domain/estimate-room-options.js";
import type { ClientSession } from "mongoose";
import { ApiError } from "../middleware/errors.js";
import { readEstimatorCatalogueRecommendations, resolveEstimatorCatalogueLines } from "./estimator-catalogue.service.js";
import { quotationTierChoices, visibleQuotationSources } from "./quotation-setup.service.js";

type Row = Record<string, any>;
export type QuotationSource = NonNullable<ReturnType<Awaited<ReturnType<typeof resolveEstimatorCatalogueLines>>["get"]>>;

export function quotationSourceIdentity(source: QuotationSource) {
  return { revisionId: source.line.revisionId, itemVersion: source.line.itemVersion,
    revisionVersion: source.line.revisionVersion, uomId: source.line.uom.id };
}

export function quotationSourceGrouping(source: QuotationSource) {
  return { mainBasketId: source.line.basketId, mainBasketName: source.mainBasketName,
    subBasketId: source.line.subBasketId, subBasketName: source.subBasketName };
}

export function quotationSavedMode(estimate: Row, mainLineId: string): "pmc" | "sub_vendor" | "in_house" {
  const existing = estimate.lineItems.find((line: Row) => line.mainLineId === mainLineId);
  return ["pmc", "sub_vendor", "in_house"].includes(existing?.pricingMode) ? existing.pricingMode : "sub_vendor";
}

export function quotationClassification(estimate: Row, mainLineId: string, basketId: string): "standard" | "special" {
  const value = estimate.lineItems.find((line: Row) => line.mainLineId === mainLineId)?.classification ??
    estimate.selectedMainBasketClassifications?.find((entry: Row) => entry.mainBasketId === basketId)?.classification;
  return value === "special" ? "special" : "standard";
}

export async function quotationPricingModeChoices(line: Row, source: QuotationSource | undefined, session?: ClientSession) {
  const modes = line.classification === "special" ? ["pmc", "sub_vendor", "in_house"] as const : ["sub_vendor"] as const;
  const options = [];
  for (const pricingMode of modes) options.push({ pricingMode,
    choices: await quotationTierChoices({ ...line, pricingMode,
      ...(pricingMode === line.pricingMode ? {} : { selectedInHouseComponentIds: undefined }) }, source, session) });
  return options;
}

export async function quotationCandidateFor(estimate: Row, source: QuotationSource, client = false) {
  const prior = estimate.lineItems.find((line: Row) => line.mainLineId === source.line.mainLineId);
  let modeTier = prior?.modeTier ?? source.line.applicableTiers[0] ?? "signature";
  const pricingMode = quotationSavedMode(estimate, source.line.mainLineId);
  const classification = quotationClassification(estimate, source.line.mainLineId, source.line.basketId);
  const choiceLine = { quantity: 1, uomId: source.line.uom.id, pricingMode, modeTier, classification };
  const pricingModeChoices = await quotationPricingModeChoices(choiceLine, source);
  const choices = pricingModeChoices.find(option => option.pricingMode === pricingMode)?.choices ?? await quotationTierChoices(choiceLine, source);
  if (!prior) modeTier = choices.find(choice => choice.available)?.modeTier ?? modeTier;
  const restricted = client && (source.line.itemType === "temporary" || prior?.itemType === "temporary");
  // The current option identifies the item for quantity and room edits. Never
  // project a candidate's unreviewed price, component breakdown or other tiers.
  const selection = restricted ? choices.filter(choice => choice.modeTier === modeTier).map(choice => ({
    modeTier: choice.modeTier, available: choice.available, source: choice.source, unavailableReason: choice.unavailableReason,
    ratePaise: null, amountPaise: null
  })) : choices;
  return { mainLineId: source.line.mainLineId, applicableRoomCategories: source.line.applicableRoomCategories ?? [], name: source.line.name, source: quotationSourceIdentity(source),
    ...quotationSourceGrouping(source), pricingMode, modeTier, classification, pricingModeChoices: restricted ? [] : pricingModeChoices,
    ...(restricted && { priceReview: "pending" as const }), dimensionsMandatory: source.line.dimensionsMandatory,
    dimensionRule: source.line.dimensionRule, uomName: source.line.uom.name, choices: selection };
}

export function quotationCandidateAvailable(candidate: Awaited<ReturnType<typeof quotationCandidateFor>>) {
  return candidate.priceReview ? candidate.choices.some(choice => choice.available)
    : candidate.pricingModeChoices.some(option => option.choices.some(choice => choice.available));
}

const unavailable = (): never => {
  throw new ApiError(409, "QUOTATION_CONFIGURATION_CHANGED", "Review the current item configuration before continuing.");
};

/** Caller has established project authority. Hidden saved scope is never a candidate, even if now visible. */
export async function quotationVisibleRecommendationSources(estimate: Row, session?: ClientSession, mainLineIds?: readonly string[]) {
  const sources = await visibleQuotationSources(estimate, session, true, mainLineIds);
  for (const line of estimate.lineItems) if (line.clientVisible === false) sources.delete(line.mainLineId);
  return sources;
}

/** Resolve only current must-add edges between visible, eligible source/target identities. */
export async function quotationMandatoryTargets(
  sourceIds: readonly string[], sources: ReadonlyMap<string, QuotationSource>, session?: ClientSession,
  relationships?: Awaited<ReturnType<typeof readEstimatorCatalogueRecommendations>>
) {
  // Mutation callers already fence and validate their chosen identities and pricing. Preserve
  // those relationships independently of the new-choice filter; reads supply filtered edges.
  const response = relationships ?? await readEstimatorCatalogueRecommendations(sourceIds, true, session, [...sources.keys()], "any");
  const targets = new Map<string, Set<string>>();
  for (const relation of response.sources) {
    const source = sources.get(relation.mainLineId);
    if (!source || !relation.available || relation.revisionId !== source.line.revisionId ||
      relation.revisionVersion !== source.line.revisionVersion || relation.itemVersion !== source.line.itemVersion) unavailable();
    const ids = new Set<string>();
    for (const rule of relation.rules) {
      if (rule.requirement !== "must" || !rule.available) continue;
      const children = rule.targetKind === "main_line" ? [{ mainLineId: rule.targetMainLineId,
        revisionId: rule.targetRevisionId, revisionVersion: rule.targetRevisionVersion, itemVersion: rule.targetItemVersion }] : rule.children ?? [];
      for (const child of children) {
        if (!child.mainLineId || child.mainLineId === relation.mainLineId) continue;
        const target = sources.get(child.mainLineId);
        if (!target || target.line.basketId !== rule.targetBasketId || target.line.subBasketId !== rule.targetSubBasketId) continue;
        if (target.line.revisionId !== child.revisionId || target.line.revisionVersion !== child.revisionVersion ||
          target.line.itemVersion !== child.itemVersion) unavailable();
        ids.add(child.mainLineId);
      }
    }
    targets.set(relation.mainLineId, ids);
  }
  return targets;
}

export interface QuotationRecommendationInput {
  expectedVersion: number;
  roomId: string;
  sources: Array<{ mainLineId: string; source: ReturnType<typeof quotationSourceIdentity> }>;
  limit: number;
  offset: number;
}

/** Read-only projection: never return raw rules, hidden IDs, internal reasons or hidden counts. */
export async function readQuotationRecommendations(estimate: Row, input: QuotationRecommendationInput, client = false) {
  if (estimate.version !== input.expectedVersion) {
    throw new ApiError(409, "ESTIMATE_VERSION_CONFLICT", "The quotation changed. Refresh before continuing.");
  }
  const room = (estimate.rooms ?? []).find((entry: Row) => entry.id === input.roomId);
  if (!room) {
    throw new ApiError(404, "QUOTATION_NOT_FOUND", "Quotation unavailable.");
  }
  const sourceIds = input.sources.map(source => source.mainLineId);
  const selectedIds = [...new Set([...sourceIds, ...estimate.lineItems.filter((line: Row) =>
    line.roomId === input.roomId && line.included !== false).map((line: Row) => String(line.mainLineId))])];
  const relationships = await readEstimatorCatalogueRecommendations(sourceIds, true, undefined, selectedIds, "any");
  const targetIds = relationships.sources.flatMap(source => source.rules.flatMap(rule => rule.requirement !== "must" || !rule.available ? [] :
    rule.targetKind === "main_line" ? rule.targetMainLineId ? [rule.targetMainLineId] : [] : (rule.children ?? []).map(child => child.mainLineId)));
  // Keep visible unpriced sources available for selected-item review and required-target messages.
  const sources = await quotationVisibleRecommendationSources(estimate, undefined,
    [...new Set([...sourceIds, ...targetIds, ...relationships.unpricedTargetMainLineIds])]);
  for (const selection of input.sources) {
    const source = sources.get(selection.mainLineId);
    if (!source || !(estimate.selectedMainBasketIds ?? []).includes(source.line.basketId)) {
      throw new ApiError(404, "QUOTATION_NOT_FOUND", "Quotation unavailable.");
    }
    if (!isMainLineApplicableToRoom(source.line.applicableRoomCategories, room.typeId)) {
      throw new ApiError(400, "QUOTATION_RECOMMENDATION_SOURCE_INVALID", "Choose a current recommendation source in the same room.");
    }
    if (Object.entries(quotationSourceIdentity(source)).some(([key, value]) =>
      selection.source[key as keyof typeof selection.source] !== value)) unavailable();
    const prior = estimate.lineItems.find((line: Row) => line.mainLineId === selection.mainLineId && line.roomId === input.roomId);
    if (prior && (prior.mainBasketId !== source.line.basketId || prior.subBasketId !== source.line.subBasketId ||
      prior.uomId !== source.line.uom.id)) unavailable();
  }
  const edges = await quotationMandatoryTargets(sourceIds, sources, undefined, relationships);
  const candidates = new Map<string, Awaited<ReturnType<typeof quotationCandidateFor>>>();
  for (const target of sources.values()) candidates.set(target.line.mainLineId, await quotationCandidateFor(estimate, target, client));
  const candidateAvailable = (id: string) => candidates.has(id) && quotationCandidateAvailable(candidates.get(id)!);
  const unpricedTargets = [...sources.values()].filter(target => !candidateAvailable(target.line.mainLineId));
  const requiresPriceReview = relationships.sources.some(relation => relation.rules.some(rule => {
    if (rule.requirement !== "must") return false;
    return unpricedTargets.some(target => target.line.basketId === rule.targetBasketId && target.line.subBasketId === rule.targetSubBasketId &&
      (rule.targetKind === "sub_basket" || target.line.mainLineId === rule.targetMainLineId));
  }));
  const targetSources = new Map<string, Array<{ mainLineId: string; name: string }>>();
  for (const [sourceId, targets] of edges) {
    for (const targetId of targets) {
      const reasons = targetSources.get(targetId) ?? [];
      reasons.push({ mainLineId: sourceId, name: sources.get(sourceId)!.line.name });
      targetSources.set(targetId, reasons);
    }
  }
  const roomAllows = (id: string) => isMainLineApplicableToRoom(sources.get(id)!.line.applicableRoomCategories, room.typeId);
  const roomConflict = [...targetSources.keys()].some(id => !roomAllows(id));
  const orderedTargetIds = [...targetSources.keys()].filter(id => roomAllows(id) && (candidateAvailable(id) || selectedIds.includes(id))).sort((left, right) =>
    sources.get(left)!.line.name.localeCompare(sources.get(right)!.line.name) || left.localeCompare(right));
  const items = [];
  for (const id of orderedTargetIds.slice(input.offset, input.offset + input.limit)) {
    const source = sources.get(id)!;
    items.push({ candidate: candidates.get(id)!,
      sourceMainLines: targetSources.get(id)!.sort((left, right) => left.name.localeCompare(right.name) || left.mainLineId.localeCompare(right.mainLineId)),
      requiresSetup: !(estimate.selectedMainBasketIds ?? []).includes(source.line.basketId) });
  }
  return { projectId: String(estimate.projectId), estimateId: String(estimate._id), estimateVersion: Number(estimate.version),
    roomId: input.roomId, items, total: orderedTargetIds.length, limit: input.limit, offset: input.offset,
    ...(roomConflict ? { reviewMessage: "Some required items do not apply to this room or place. Ask your team to review the recommendation." } : requiresPriceReview ? { reviewMessage: "Some required items have no base price greater than zero. Ask your team to review them." } : {}) };
}
