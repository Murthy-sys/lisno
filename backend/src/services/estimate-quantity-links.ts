import type { ClientSession } from "mongoose";
import { assertMeasurementQuantities } from "../domain/estimate-quantities.js";
import { ApiError } from "../middleware/errors.js";
import { readEstimatorCatalogueRecommendations } from "./estimator-catalogue.service.js";

/** Never accept a user-supplied origin ID as proof of a relationship. */
export async function validateQuantityLinks(
  rooms: Parameters<typeof assertMeasurementQuantities>[0],
  lines: Parameters<typeof assertMeasurementQuantities>[1],
  session?: ClientSession
) {
  const links = assertMeasurementQuantities(rooms, lines);
  if (!links?.length) return;
  const sourceIds = [...new Set(links.map(link => link.origin))];
  const targets = [...new Set(links.map(link => link.target))];
  const response = await readEstimatorCatalogueRecommendations(sourceIds, true, session, targets, "any");
  const edges = new Map<string, Set<string>>();
  for (const source of response.sources) {
    if (!source.available) continue;
    const supported = new Set<string>();
    for (const rule of source.rules) {
      if (!rule.available) continue;
      if (rule.targetKind === "main_line" && rule.targetMainLineId) supported.add(rule.targetMainLineId);
      for (const child of rule.children ?? []) if (child.available) supported.add(child.mainLineId);
    }
    edges.set(source.mainLineId, supported);
  }
  if (links.some(link => !edges.get(link.origin)?.has(link.target))) {
    throw new ApiError(409, "ESTIMATE_QUANTITY_PARENT_INVALID",
      "A linked recommendation has changed. Refresh the available items and review its quantity source.");
  }
}
