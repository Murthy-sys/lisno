import type { PlanFurniture } from "../../../../backend/src/contracts/plan-furniture";

export type PlanFurnitureKind = PlanFurniture["items"][number]["kind"];
export type FurnitureCount = { kind: PlanFurnitureKind; quantity: number };
export const furnitureLabels: Record<PlanFurnitureKind, string> = {
  bed: "Bed", sofa: "Sofa", diningTable: "Dining table", chair: "Chair", coffeeTable: "Coffee table",
  wardrobe: "Wardrobe", desk: "Desk", sideTable: "Side table"
};

export function savedFurniture(value: unknown, uploadedAt?: string): PlanFurniture | undefined {
  const record = value as Partial<PlanFurniture> | undefined;
  if (!uploadedAt || record?.uploadedAt !== uploadedAt || !Array.isArray(record.items) ||
      record.items.length > Object.keys(furnitureLabels).length ||
      record.items.some(item => !item || !Object.hasOwn(furnitureLabels, item.kind) ||
        !Number.isInteger(item.quantity) || item.quantity < 0 || item.quantity > 99 ||
        !Number.isInteger(item.detected) || item.detected < 1 || item.detected > 99)) return;
  return { uploadedAt, items: record.items };
}

// Keep edits (including a removed item) when the same attachment is read again.
export function mergeFurniture(uploadedAt: string, counts: readonly FurnitureCount[], prior: unknown): PlanFurniture {
  const saved = savedFurniture(prior, uploadedAt);
  const items = counts.map(({ kind, quantity }) =>
    saved?.items.find(item => item.kind === kind) ?? { kind, detected: quantity, quantity });
  return { uploadedAt, items };
}
