import { buildConfiguredLines, createConfiguredLine, type ConfiguredEstimateRoom, type ConfiguredLineDraft } from "./configuredEstimate";
import type { EstimationCatalogue } from "./estimationCatalogueApi";

/** Explicitly create test rows; production catalogue browsing never creates these drafts. */
export function configuredLineFixtures(catalogue: EstimationCatalogue, rooms: readonly ConfiguredEstimateRoom[],
  baskets: ReadonlySet<string>, previous: readonly ConfiguredLineDraft[] = [], preservePersisted = false): ConfiguredLineDraft[] {
  const targets = catalogue.items.filter(basket => baskets.has(basket.id)).flatMap(basket => [
    ...(basket.directTemporaryItems ?? []).map(item => ({ mainLineId: item.mainLineId, basketId: basket.id, subBasketId: null })),
    ...basket.subBaskets.flatMap(subBasket => [...subBasket.mainLines, ...(subBasket.temporaryItems ?? [])].map(item => ({ mainLineId: item.mainLineId, basketId: basket.id, subBasketId: subBasket.id })))
  ]);
  const prior = new Map(previous.map(line => [line.key, line]));
  const fresh = rooms.flatMap(room => targets.flatMap(target => {
    const line = createConfiguredLine(catalogue, room, target);
    return line ? [prior.get(line.key) ?? line] : [];
  }));
  return buildConfiguredLines(catalogue, rooms, baskets, fresh, preservePersisted);
}


/** A complete quantity-independent PMC configuration for fixtures exercising unrelated controls. */
export function pmcPricingFixture(baseRatePaise: number | null) {
  return baseRatePaise === null ? undefined : { baseRatePaise, lowQuantityLimit: "1", impactBps: 0, pmcMarginBps: 2000 };
}

/** Complete zero-impact policies for fixtures whose assertions concern other controls. */
export function profitPricingFixture(subVendor: number | null, inHouse: number | null = null) {
  const scopes = (baseRatePaise: number | null) => baseRatePaise === null ? []
    : [{ baseRatePaise, profitBps: 0, lowQuantity: { limit: "0", impactBps: 0 } }];
  return { sub_vendor: scopes(subVendor), in_house: scopes(inHouse) };
}

export function zeroImpactTierPricingFixture(rates: { pmc: number | null; sub_vendor: number | null; in_house: number | null }) {
  return { signature: { modeBaseRatesPaise: rates, profitPricing: profitPricingFixture(rates.sub_vendor, rates.in_house),
    pmcPricing: pmcPricingFixture(rates.pmc) } };
}

/** Model a current catalogue response for older fixtures without freezing mutable rate inputs. */
export function withZeroImpactCataloguePolicies<T>(value: T): T {
  if (Array.isArray(value)) return value.map(item => withZeroImpactCataloguePolicies(item)) as T;
  if (!value || typeof value !== "object") return value;
  const row = Object.fromEntries(Object.entries(value).map(([key, item]) => [key, withZeroImpactCataloguePolicies(item)]));
  if (typeof row.mainLineId === "string" && row.modeBaseRatesPaise && typeof row.modeBaseRatesPaise === "object" &&
    row.tierPricing === undefined && row.itemType !== "temporary") {
    const rates = row.modeBaseRatesPaise as { pmc: number | null; sub_vendor: number | null; in_house: number | null };
    row.tierPricing = { signature: { ...zeroImpactTierPricingFixture(rates).signature,
      ...(row.pmcPricing !== undefined ? { pmcPricing: row.pmcPricing } : {}),
      ...(row.inHouseComponents !== undefined ? { inHouseComponents: row.inHouseComponents } : {}),
      ...(row.inHouseUsage !== undefined ? { inHouseUsage: row.inHouseUsage } : {}),
      ...(row.inHousePricingState !== undefined ? { inHousePricingState: row.inHousePricingState } : {}) } };
  }
  return row as T;
}
