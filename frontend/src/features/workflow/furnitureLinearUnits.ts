import { FURNITURE_DIMENSION_UNITS } from "../../../../shared/projects/furnitureDimensionUnits";

export const furnitureLinearUnits = FURNITURE_DIMENSION_UNITS;
export type FurnitureLinearUnit = typeof furnitureLinearUnits[number];

export function isFurnitureLinearUnit(value: string): value is FurnitureLinearUnit {
  return furnitureLinearUnits.some(unit => unit === value);
}

export function savedFurnitureLinearUnit(value: string): FurnitureLinearUnit | "" {
  const normalized = value.trim().toLowerCase();
  return isFurnitureLinearUnit(normalized) ? normalized : "";
}
