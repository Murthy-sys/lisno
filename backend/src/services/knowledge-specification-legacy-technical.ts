import { isDeepStrictEqual } from "node:util";
import { ApiError } from "../middleware/errors.js";

const object = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === "object" && !Array.isArray(value);

/** Compatibility only: misplaced saved data survives edits, but cannot be newly authored here. */
export function preserveLegacySpecificationTechnicalDetails(previous: unknown, next: unknown): void {
  if (!object(next)) return;
  const before = object(previous) ? previous : {};
  if (Array.isArray(next.specifications)) {
    const saved = new Map((Array.isArray(before.specifications) ? before.specifications : [])
      .filter(object).map(row => [row.id, row]));
    for (const row of next.specifications) {
      if (!object(row)) continue;
      const prior = saved.get(row.id);
      if (Object.hasOwn(row, "technicalDetails") && !isDeepStrictEqual(row.technicalDetails, prior?.technicalDetails)) {
        throw new ApiError(422, "MATERIAL_TECHNICAL_DETAILS_ONLY", "Edit technical specifications in Material Configuration.");
      }
      if (prior && Object.hasOwn(prior, "technicalDetails")) row.technicalDetails = structuredClone(prior.technicalDetails);
    }
  }
  for (const [key, value] of Object.entries(next)) {
    if (key === "specifications") continue;
    if (Array.isArray(value)) {
      const old = Array.isArray(before[key]) ? before[key] : [];
      value.forEach((entry, index) => preserveLegacySpecificationTechnicalDetails(old[index], entry));
    } else preserveLegacySpecificationTechnicalDetails(before[key], value);
  }
}
