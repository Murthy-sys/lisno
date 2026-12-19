import {
  configuredLineAmountPaise, configuredLineCanInclude, updateConfiguredLinePricing,
  type ConfiguredEstimateRoom, type ConfiguredLineDraft
} from "./configuredEstimate";
import type { PlanCatalogue } from "./floorPlanItems";
import { mergeFurniture, savedFurniture, type FurnitureCount, type PlanFurnitureKind } from "./planFurniture";
import { buildSalesEstimateCatalogue } from "./salesEstimateCatalogue";

// A symbol identifies the furniture, not its size, finish, model or bundle.
const names: Record<PlanFurnitureKind, readonly string[]> = {
  bed: ["bed", "beds"],
  sofa: ["sofa", "sofas", "couch", "couches"],
  diningTable: ["dining table", "dining tables"],
  chair: ["chair", "chairs"],
  coffeeTable: ["coffee table", "coffee tables", "centre table", "centre tables", "center table", "center tables"],
  wardrobe: ["wardrobe", "wardrobes"],
  desk: ["desk", "desks"],
  sideTable: ["side table", "side tables"]
};

function normalize(name: string) {
  return name.normalize("NFKC").trim().toLowerCase().replace(/[\s_-]+/gu, " ");
}

// Both representations must describe individual pieces. Missing area rules
// alone also occur for lengths, sets, installation points and unknown units.
function pieces(unit: string) {
  return /^(?:nos?|numbers?|ea|each|units?|pieces?|pcs?)$/.test(normalize(unit).replace(/[\s.]/g, ""));
}

export function existingFurniture(lines: readonly ConfiguredLineDraft[], roomId: string, kind: PlanFurnitureKind): boolean {
  return lines.some(line => {
    if (line.roomId !== roomId) return false;
    // A prior Sales choice, even an excluded variant such as "King bed",
    // prevents importing another generic item on a repeat read.
    const name = normalize(line.mainLineName.split(/\s+-\s+|\s*\(/, 1)[0]);
    return names[kind].some(alias => name === alias || name.endsWith(" " + alias));
  });
}

export function furnitureLine({ catalogue, lines }: PlanCatalogue, room: ConfiguredEstimateRoom,
  kind: PlanFurnitureKind, count: number): ConfiguredLineDraft | undefined {
  if (!Number.isSafeInteger(count) || count <= 0 || existingFurniture(lines, room.id, kind)) return;
  const candidates = buildSalesEstimateCatalogue({
    catalogue, room, lines, selectedMainBasketIds: new Set(catalogue.items.map(basket => basket.id)),
    previewItem: item => Boolean(item.applicableRoomCategories?.length) && names[kind].includes(normalize(item.name)) &&
      item.itemStatus === "active" && item.revisionStatus === "active" && item.clientVisible !== false &&
      Boolean(item.mainLineId.trim() && item.revisionId.trim() && item.uom.id.trim()) &&
      Number.isSafeInteger(item.itemVersion) && (item.itemVersion ?? 0) > 0 &&
      Number.isSafeInteger(item.revisionVersion) && (item.revisionVersion ?? 0) > 0 &&
      (item.itemType !== "temporary" || catalogue.readyNonActiveSupported === true) &&
      !item.dimensionsMandatory && pieces(item.uom.code) && pieces(item.uom.name)
  }).filter(row => row.isPreview && configuredLineCanInclude(row.line));

  if (candidates.length !== 1) return;
  const draft = updateConfiguredLinePricing(candidates[0].line, { included: true, quantityBasis: "manual", quantity: count });
  return (configuredLineAmountPaise(draft) ?? 0) > 0 ? draft : undefined;
}

export function matchRoomFurniture(room: ConfiguredEstimateRoom, prior: unknown, uploadedAt: string,
  counts: FurnitureCount[], lines: readonly ConfiguredLineDraft[], catalogue?: PlanCatalogue) {
  const found = mergeFurniture(uploadedAt, counts, prior);
  const priced: ConfiguredLineDraft[] = [];
  const pending = found.items.filter(({ kind, quantity }) => {
    if (existingFurniture(lines, room.id, kind)) return false;
    const match = catalogue && furnitureLine(catalogue, room, kind, quantity);
    if (!match) return true;
    priced.push(match);
    return false;
  });
  return { priced, pending: pending.length ? { uploadedAt, items: pending } : undefined };
}

export function pendingRoomFurniture(room: { id: string; planFurniture?: unknown }, uploadedAt: string | undefined,
  lines: readonly ConfiguredLineDraft[]) {
  const saved = savedFurniture(room.planFurniture, uploadedAt);
  if (!saved) return;
  const items = saved.items.filter(({ kind }) => !existingFurniture(lines, room.id, kind));
  return items.length ? { ...saved, items } : undefined;
}

// Sales may choose a specific variant from Add items after reviewing the count.
export function applyFurnitureQuantity(line: ConfiguredLineDraft, prior: unknown, uploadedAt?: string) {
  if (line.dimensionsMandatory || !pieces(line.uomName)) return line;
  const item = savedFurniture(prior, uploadedAt)?.items.find(row => existingFurniture([line], line.roomId, row.kind));
  return item?.quantity ? updateConfiguredLinePricing(line, { quantityBasis: "manual", quantity: item.quantity }) : line;
}
