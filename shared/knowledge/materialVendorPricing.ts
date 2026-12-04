import type { MaterialPackQuantity } from "./materialConfigurationEngine";

export const MATERIAL_VENDOR_PRICE_BASES = ["per_pack", "per_unit"] as const;
export type MaterialVendorPriceBasis = (typeof MATERIAL_VENDOR_PRICE_BASES)[number];

/** Dates are ISO calendar days in UTC. effectiveTo is exclusive. */
export interface MaterialVendorPriceUpsert {
  readonly id?: string;
  readonly expectedVersion: number;
  readonly vendorId: string;
  readonly pricePaise: number;
  readonly basis: MaterialVendorPriceBasis;
  readonly effectiveFrom: string;
  readonly effectiveTo: string | null;
}

export interface MaterialVendorPrice extends Omit<MaterialVendorPriceUpsert, "id" | "expectedVersion"> {
  readonly id: string;
  readonly mainLineId: string;
  readonly itemId: string;
  readonly vendorName: string;
  readonly version: number;
  readonly priceUnit: string;
  readonly packQuantity: MaterialPackQuantity | null;
  readonly updatedAt: string;
}

export interface MaterialVendorPriceList {
  readonly items: readonly MaterialVendorPrice[];
}
