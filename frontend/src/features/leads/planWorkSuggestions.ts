import { roomCategoryForType } from "../../../../shared/estimation/estimateRoomOptions";
import { automaticQuantity, roomGeometry, type RoomMeasurements } from "../../../../shared/estimation/roomMeasurements";
import type { ConfiguredEstimateRoom } from "./configuredEstimate";

export interface PlanWork {
  name: string;
  category: string;
  quantity: number;
  unit: string;
  basis: "floor" | "ceiling" | "walls" | "perimeter";
}

// These are measured scopes to review, never catalogue identities or priced lines.
export function unmatchedPlanWork(room: ConfiguredEstimateRoom & RoomMeasurements, covered: ReadonlySet<string>): PlanWork[] {
  const geometry = roomGeometry(room);
  const category = roomCategoryForType(room.typeId);
  if (geometry.error || geometry.floor == null || category === "tv_unit") return [];

  // Repeated room labels can still be awaiting a destination during plan review.
  const bathroom = category === "bathroom" || (!category && /\b(?:toilet|bathroom|wc)\b/i.test(room.label));
  const outdoor = category === "balcony" || (!category && /\b(?:balcony|utility|terrace)\b/i.test(room.label));
  const tiled = bathroom || outdoor || category === "kitchen";
  const work: PlanWork[] = [];
  function suggest(basis: PlanWork["basis"], name: string, category: string) {
    if (covered.has(basis) || work.length >= 3) return;
    const unit = basis === "perimeter" ? "ft" : "sq ft";
    const quantity = automaticQuantity(room, basis, unit, 3);
    if (quantity != null) work.push({ name, category, quantity, unit, basis });
  }

  suggest("floor", tiled ? "Non-slip floor tiling" : "Flooring", "Flooring");
  // A balcony outline does not establish a roof or enclosing walls.
  if (outdoor) return work;
  if (!covered.has("ceilingFinish")) {
    suggest("ceiling", bathroom ? "Moisture-resistant ceiling painting" : "Ceiling painting", "Painting");
  }
  if (geometry.walls != null) {
    if (bathroom) suggest("walls", "Full-height wall tiling", "Tiling");
    else suggest("walls", "Wall painting", "Painting");
  }
  if (!bathroom && !covered.has("cove")) {
    suggest("perimeter", "Skirting (provisional full perimeter)", "Skirting");
  }
  return work;
}
