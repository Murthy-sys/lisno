import { roomCategoryForType } from "../../../../shared/estimation/estimateRoomOptions";
import { roomGeometry, type QuantityBasis, type RoomMeasurements } from "../../../../shared/estimation/roomMeasurements";
import { configuredLineAmountPaise, configuredLineCanInclude, type ConfiguredEstimateRoom, type ConfiguredLineDraft } from "./configuredEstimate";
import { isRoomAreaLighting, resolveQuantities, roomDimensionBasis, suggestedSurface } from "./estimateQuantityResolver";
import type { EstimationCatalogue } from "./estimationCatalogueApi";
import { buildSalesEstimateCatalogue, type SalesEstimateCatalogueRow } from "./salesEstimateCatalogue";

type Surface = Exclude<QuantityBasis, "manual" | "parent">;
type Work = Surface | "lighting" | "ceilingFinish";
export const surfaceLabels: Record<Surface, string> = {
  ceiling: "Ceiling", floor: "Floor", walls: "Net walls", perimeter: "Perimeter"
};

export interface PlanCatalogue {
  catalogue: EstimationCatalogue;
  lines: readonly ConfiguredLineDraft[];
  baskets: ReadonlySet<string>;
}

interface SurfaceChoices {
  work: Work;
  basis: Surface;
  options: ConfiguredLineDraft[];
  suggestedId?: string;
}

// A unit tells us how to measure a job, not which jobs are alternatives.
// In particular, lights sold by area do not replace flooring or ceiling paint.
function measuredWork(line: Pick<ConfiguredLineDraft, "mainLineName" | "uomName">): { work: Work; basis: Surface } | undefined {
  if (isRoomAreaLighting(line)) return { work: "lighting", basis: "floor" };
  const basis = suggestedSurface(line);
  if (!basis || basis === "manual" || basis === "parent") return;
  const finish = basis === "ceiling" && /\b(?:paint|painting|primer|emulsion|distemper)\b/i.test(line.mainLineName);
  return { work: finish ? "ceilingFinish" : basis, basis };
}

export function coveredPlanWork(lines: readonly ConfiguredLineDraft[], roomId: string) {
  const covered = new Set<string>();
  for (const line of lines) {
    if (line.roomId !== roomId || !line.included) continue;
    const key = measuredWork(line)?.work ?? line.quantityBasis;
    if (key) covered.add(key);
    if (/\b(?:lighting|lights?)\b/i.test(line.mainLineName)) covered.add("lighting");
  }
  return covered;
}

export function measuredPlanLine(line: ConfiguredLineDraft, room: ConfiguredEstimateRoom & RoomMeasurements) {
  const rule = measuredWork(line);
  if (!rule || (roomCategoryForType(room.typeId) === "balcony" && rule.basis !== "floor") ||
      (line.dimensionsMandatory && roomDimensionBasis(line) !== rule.basis)) return;
  const [linked] = resolveQuantities([{ ...line, included: true, quantityBasis: rule.basis }], [room]);
  if (linked && linked.quantityBasis === rule.basis && Number.isFinite(linked.quantity) &&
      linked.quantity > 0 && (configuredLineAmountPaise(linked) ?? 0) > 0) return linked;
}

// An empty Applicable rooms / places list permits manual use everywhere.
// It does not request an automatic selection in every measured room.
export function mappedPlanRows(catalogue: EstimationCatalogue, room: ConfiguredEstimateRoom & RoomMeasurements,
  lines: readonly ConfiguredLineDraft[]): SalesEstimateCatalogueRow[] {
  const geometry = roomGeometry(room);
  if (geometry.error || geometry.floor == null) return [];
  const previews = buildSalesEstimateCatalogue({
    catalogue, room, lines, selectedMainBasketIds: new Set(catalogue.items.map(basket => basket.id)),
    // buildSalesEstimateCatalogue enforces the room category including aliases, identity and price visibility.
    previewItem: item => Boolean(item.applicableRoomCategories?.length) && item.itemStatus === "active" &&
      item.revisionStatus === "active" && item.clientVisible !== false &&
      (item.itemType !== "temporary" || Boolean(catalogue.readyNonActiveSupported && item.itemVersion && item.revisionVersion))
  });
  return previews.flatMap(row => {
    if (!row.isPreview || !configuredLineCanInclude(row.line)) return [];
    const linked = measuredPlanLine(row.line, room);
    // A mapped product is an option. Sales must supply any amount that the plan cannot measure.
    const line = linked ? { ...linked, included: false } : { ...row.line, quantity: Number.NaN };
    return [{ ...row, line }];
  });
}

// Only preview rows can become new work. Re-use the same quantity, tier and
// approval paths used by Add items. Never turn a fixture count into an area.
export function planItemChoices({ catalogue, lines, baskets }: PlanCatalogue,
  room: ConfiguredEstimateRoom & RoomMeasurements, selectedIds?: readonly string[]): SurfaceChoices[] {
  const defaults = new Set<string>();
  const assigned = new Set<string>();
  const previews = buildSalesEstimateCatalogue({
    catalogue, room, lines, selectedMainBasketIds: new Set(catalogue.items.map(basket => basket.id)),
    previewItem: item => {
      if (item.itemStatus !== "active" || item.revisionStatus !== "active" || item.clientVisible === false ||
          (item.itemType === "temporary" && (!catalogue.readyNonActiveSupported || !item.itemVersion || !item.revisionVersion)) ||
          !measuredWork({ mainLineName: item.name, uomName: item.uom.name })) return false;
      if (item.applicableRoomCategories?.length) assigned.add(item.mainLineId);
      if (item.showByDefault) defaults.add(item.mainLineId);
      return true;
    }
  });
  const groups = new Map<Work, SurfaceChoices>();
  for (const preview of previews) {
    if (!preview.isPreview || !configuredLineCanInclude(preview.line)) continue;
    const line = measuredPlanLine(preview.line, room);
    const rule = line && measuredWork(line);
    if (!line || !rule) continue;
    const group = groups.get(rule.work) ?? { ...rule, options: [] as ConfiguredLineDraft[] };
    group.options.push(line);
    groups.set(rule.work, group);
  }
  const existing = lines.filter(line => line.roomId === room.id);
  const covered = coveredPlanWork(existing, room.id);
  const isFalseCeiling = (line: ConfiguredLineDraft) =>
    measuredWork(line)?.work === "ceiling" && /\b(?:pop|false|gypsum)\b/i.test(line.mainLineName);
  for (const group of groups.values()) {
    const { options, work } = group;
    const mapped = options.filter(line => assigned.has(line.mainLineId));
    const scoped = mapped.filter(line => baskets.has(line.mainBasketId));
    const preferred = scoped.length ? scoped : mapped;
    const visible = preferred.filter(line => defaults.has(line.mainLineId));
    const choices = visible.length ? visible : preferred;
    // An existing selection or exclusion always wins. Conditional finishes
    // require Sales to confirm the room actually has that kind of ceiling.
    if (choices.length !== 1 || covered.has(work) || existing.some(line => {
      const known = measuredWork(line);
      return known ? known.work === work : line.quantityBasis === group.basis;
    })) continue;
    const choice = choices[0];
    if (work === "ceilingFinish" && /\bfalse ceiling\b/i.test(choice.mainLineName)) continue;
    if (isFalseCeiling(choice) && (covered.has("lighting") || covered.has("ceilingFinish"))) continue;
    if (choice.itemType === "temporary" && (work !== "lighting" || existing.length)) continue;
    group.suggestedId = choice.mainLineId;
  }
  // Suppress overlapping work only when the package is actually selected.
  // Its required lights and paint are added by the recommendation engine.
  const ceiling = groups.get("ceiling");
  const selectedCeiling = ceiling?.options.find(line => selectedIds
    ? selectedIds.includes(line.mainLineId) : line.mainLineId === ceiling.suggestedId);
  if ((selectedCeiling && isFalseCeiling(selectedCeiling)) || existing.some(line => line.included && isFalseCeiling(line))) {
    groups.delete("lighting");
    groups.delete("ceilingFinish");
  }
  return Array.from(groups.values());
}
