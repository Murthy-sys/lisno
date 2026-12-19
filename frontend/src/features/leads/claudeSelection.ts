import type { ClaudeDraftOutput, ClaudeDraftSelection } from "../../../../backend/src/contracts/estimate-claude";
import type { EstimateDraftEligibility } from "../../../../backend/src/contracts/estimate-draft-eligibility";
import { estimatePriceIncludingGst } from "../../../../shared/estimation/estimateGstPresentation";
import { calculateEstimateTotal } from "../../../../shared/estimation/estimateTotalRounding";
import { automaticQuantity, type RoomMeasurements } from "../../../../shared/estimation/roomMeasurements";
import {
  configuredLineAmountPaise, configuredLineCanInclude, configuredLowQuantityImpact, configuredPmcMargin,
  configuredQuantityUnits, createConfiguredLine, parseSellingRate, updateConfiguredLinePricing,
  type ConfiguredEstimateRoom, type ConfiguredLineDraft
} from "./configuredEstimate";
import { getEstimationCatalogueRecommendations, type EstimationCatalogue, type EstimationCatalogueRecommendations } from "./estimationCatalogueApi";
import { resolveQuantities } from "./estimateQuantityResolver";
import { reconcileEstimatorRequiredSelection } from "./estimatorRecommendationSelection";
import { buildRoomRecommendations, recommendationLines } from "./roomRecommendations";
import type { EstimateClassification } from "./leadsApi";

export interface ClaudeSelectionPreview {
  items: Array<{ index: number; quantity: number | null; ratePaise: number | null;
    amountPaise: number | null; adjustmentPaise: number | null; issue?: string }>;
  required: string[];
  probable: string[];
  issues: string[];
  totalPaise: number | null;
  vendorPaise: number | null;
}

type Context = {
  catalogue?: EstimationCatalogue;
  eligibility?: EstimateDraftEligibility;
  rooms: readonly (ConfiguredEstimateRoom & RoomMeasurements)[];
  lines: readonly ConfiguredLineDraft[];
  classifications: ReadonlyMap<string, EstimateClassification>;
  rules?: EstimationCatalogueRecommendations;
  legacyPaise: number;
  pricingModeEditable: boolean;
};

// Retrieve mandatory descendants only, using the same authorised catalogue reader as Builder.
export async function readDraftRules(ids: string[]): Promise<EstimationCatalogueRecommendations> {
  const seen = new Set<string>();
  const sources: EstimationCatalogueRecommendations["sources"] = [];
  let pending = [...new Set(ids)];
  while (pending.length) {
    pending.forEach(id => seen.add(id));
    if (seen.size > 1000) throw new Error("Too many linked items to preview. Review this room in Builder.");
    const rows = await getEstimationCatalogueRecommendations(pending);
    sources.push(...rows.sources);
    pending = [...new Set(rows.sources.flatMap(row => row.rules.flatMap(rule =>
      rule.available && rule.requirement === "must" ? rule.targetMainLineId ? [rule.targetMainLineId] :
        (rule.children ?? []).map(child => child.mainLineId) : [])))].filter(id => !seen.has(id));
  }
  return { sources };
}

export function reviewClaudeSelection(ctx: Context, output: ClaudeDraftOutput, choices: ClaudeDraftSelection[]) {
  const preview: ClaudeSelectionPreview = { items: [], required: [], probable: [], issues: [], totalPaise: null, vendorPaise: null };
  const added: ConfiguredLineDraft[] = [];
  const selected = new Map(choices.map(choice => [choice.index, choice]));
  const occupied = new Set(ctx.lines.filter(line => line.included || line.persistedId).map(line => line.key));
  const targets = new Map(ctx.eligibility?.candidates.map(item => [item.mainLineId, item]));
  const seen = new Set<string>();
  output.suggestions.forEach((suggestion, index) => {
    const choice = selected.get(index);
    const { modeTier, pricingMode, quantity, basis } = choice ?? suggestion;
    const target = targets.get(suggestion.mainLineId);
    const room = ctx.rooms.find(item => item.id === suggestion.roomId);
    const fail = (issue: string) => {
      preview.items.push({ index, quantity, issue, amountPaise: null, ratePaise: null, adjustmentPaise: null });
      if (choice) preview.issues.push(issue);
    };
    if (!room || !target || !ctx.catalogue || !target.roomIds.includes(room.id) || target.unit !== suggestion.unit ||
        !target.choices.some(value => value.modeTier === modeTier && value.pricingMode === pricingMode))
      return fail("Refresh the room, item and pricing choices.");
    const fresh = createConfiguredLine(ctx.catalogue, room, target);
    if (!fresh || fresh.revisionId !== target.revisionId || fresh.itemType === "temporary")
      return fail("This catalogue item changed. Refresh before adding it.");
    if (occupied.has(fresh.key) || seen.has(fresh.key)) return fail("Already in this room. The existing item will be preserved.");
    seen.add(fresh.key);
    if (quantity == null || configuredQuantityUnits(quantity, target.decimalScale, true) === null ||
        basis !== "manual" && quantity !== automaticQuantity(room, basis, target.unit, target.decimalScale))
      return fail("Enter a valid quantity or review the saved measurements.");
    const classification = ctx.classifications.get(target.basketId) ?? "standard";
    if (pricingMode !== "sub_vendor" && (classification !== "special" || !ctx.pricingModeEditable))
      return fail("Choose an available pricing method for this basket.");
    const line = updateConfiguredLinePricing(fresh, { included: true, quantityBasis: basis, quantity,
      tierPending: false, modeTier, pricingMode, classification, rateSource: "configuration" }, classification);
    const resolved = resolveQuantities([line], [room])[0]!;
    const amountPaise = estimatePriceIncludingGst(configuredLineAmountPaise(resolved));
    if (amountPaise === null || !configuredLineCanInclude(resolved) || resolved.quantity !== quantity)
      return fail("Review this item's dimensions and pricing in Builder.");
    const impact = configuredLowQuantityImpact(resolved);
    preview.items.push({ index, quantity, amountPaise, ratePaise: estimatePriceIncludingGst(parseSellingRate(resolved.rateInput).paise),
      adjustmentPaise: impact ? estimatePriceIncludingGst(impact.amountPaise) : null });
    if (choice) added.push(resolved);
  });
  if (!ctx.rules || !ctx.catalogue) {
    preview.issues.push("Verify the current required items before applying the draft.");
    return { preview, added };
  }
  let lines = [...ctx.lines.filter(line => !added.some(item => item.key === line.key)), ...added];
  const initial = new Set(lines.filter(line => line.included).map(line => line.key));
  const probable = new Set<string>();
  const edges = new Map<string, string[]>();
  // The ordinary reconciler can add new rule sources. Stop only when the selected set stabilises.
  for (let depth = 0; depth <= ctx.rules.sources.length; depth++) {
    const views = new Map(ctx.rooms.map(room => [room.id, buildRoomRecommendations({ catalogue: ctx.catalogue!,
      lines, roomId: room.id, roomTypeId: room.typeId, recommendations: ctx.rules!, includeProbable: true })]));
    probable.clear();
    for (const [roomId, view] of views) {
      if (view.stale) preview.issues.push("A rule changed. Refresh available items before applying.");
      for (const rule of recommendationLines(view.decisions)) {
        const room = ctx.rooms.find(row => row.id === roomId)!;
        if (rule.requirement === "can" && !rule.selected) probable.add(room.label + " · " + rule.name);
        if (rule.requirement === "must") for (const source of rule.reasons) {
          const id = roomId + "/" + source.sourceId;
          edges.set(id, [...new Set([...(edges.get(id) ?? []), roomId + "/" + rule.target.mainLineId])]);
        }
      }
    }
    const result = reconcileEstimatorRequiredSelection({ catalogue: ctx.catalogue, views, rooms: ctx.rooms, lines,
      classifications: ctx.classifications, pricingModeEditable: ctx.pricingModeEditable });
    preview.issues.push(...result.issues);
    if (result.lines === lines) break;
    lines = resolveQuantities([...result.lines], ctx.rooms);
    if (depth === ctx.rules.sources.length) preview.issues.push("The required items did not settle. Check the room in Builder.");
  }
  const visiting = new Set<string>(), done = new Set<string>();
  function cycle(id: string): boolean {
    if (visiting.has(id)) return true;
    if (done.has(id)) return false;
    visiting.add(id);
    if (edges.get(id)?.some(cycle)) return true;
    visiting.delete(id);
    done.add(id);
    return false;
  }
  if ([...edges.keys()].some(cycle)) preview.issues.push("A circular required-item rule needs review.");
  preview.probable = [...probable];
  preview.issues = [...new Set(preview.issues)];
  let net = ctx.legacyPaise, vendor = 0, complete = !preview.issues.length;
  for (const line of lines.filter(row => row.included)) {
    const required = !initial.has(line.key);
    const unapproved = line.itemType === "temporary" && (required || line.temporaryPricePending !== false);
    const needsTier = required && !line.persistedId && line.tierPending === undefined && (line.applicableTiers?.length ?? 0) > 1;
    const amount = configuredLineAmountPaise(line);
    const margin = line.pricingMode === "pmc" ? configuredPmcMargin(line) : null;
    if (unapproved || needsTier || amount === null || line.pricingMode === "pmc" && !margin) complete = false;
    if (required) preview.required.push(line.roomName + " · " + line.mainLineName +
      (unapproved ? " · Price approval required" : needsTier ? " · Choose a tier" : amount === null ? " · Quantity or price required" : ""));
    net += amount ?? 0;
    vendor += margin?.vendorAmountPaise ?? 0;
  }
  if (complete && Number.isSafeInteger(net)) {
    const tax = Number((BigInt(net) * 18n + 50n) / 100n);
    preview.totalPaise = calculateEstimateTotal(net, tax)?.totalPaise ?? null;
    preview.vendorPaise = vendor;
  }
  // Builder applies dependencies through its normal reconciliation, including missing-tier and approval gates.
  return { preview, added };
}
