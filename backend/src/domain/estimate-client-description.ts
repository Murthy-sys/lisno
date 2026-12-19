import { FURNITURE_VISIT_FEE_LABEL, isFurnitureVisitFeeLine } from "../contracts/furniture-visit-fee.js";

/** Keep generic catalogue placeholders out of both issued work names and accessible labels. */
export function clientEstimateItemName(value?: string | null): string | undefined {
  const name = value?.trim();
  if (!name || /^(?:temporary[ _-]+item|custom[ _-]+item|main[ _-]+line|estimate[ _-]+item)$/i.test(name)) return undefined;
  return name;
}

interface ClientDescriptionLine {
  id?: string | null;
  catalogueId?: string;
  mainLineName?: string;
  specification?: string | null;
  subBasketName?: string | null;
  mainBasketName?: string | null;
}

/** Earlier snapshots can lack a title. Never use an internal id or item type in its place. */
export function clientEstimateDescription(line: ClientDescriptionLine, legacyName?: string) {
  if (isFurnitureVisitFeeLine(line)) return { name: FURNITURE_VISIT_FEE_LABEL, specification: undefined };
  const specification = clientEstimateItemName(line.specification);
  const name = clientEstimateItemName(legacyName) ?? clientEstimateItemName(line.mainLineName) ??
    specification ?? clientEstimateItemName(line.subBasketName) ?? clientEstimateItemName(line.mainBasketName) ?? "Description unavailable";
  return { name, specification: specification === name ? undefined : specification };
}
