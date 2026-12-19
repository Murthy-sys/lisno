export const PLAN_FURNITURE_KINDS = [
  "bed", "sofa", "diningTable", "chair", "coffeeTable", "wardrobe", "desk", "sideTable"
] as const;

export type PlanFurnitureKind = typeof PLAN_FURNITURE_KINDS[number];

export type PlanFurniture = {
  uploadedAt: string;
  items: Array<{ kind: PlanFurnitureKind; detected: number; quantity: number }>;
};
