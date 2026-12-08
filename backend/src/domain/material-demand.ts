import type { z } from "zod";
import type { materialItemDetailsSchema } from "./ai-estimator-knowledge-material.js";
import type { MaterialVerificationRole } from "./material-verification.js";
import { parseScaledDecimal } from "./ai-estimator-knowledge-calculation.js";

export interface MaterialDemandInput {
  readonly workQuantity: string;
  readonly workUomId: string | null;
  readonly consumption: { readonly workUomId: string; readonly unitsPerWorkUnit: string; readonly materialUnit: string };
  readonly packQuantity?: { readonly quantity: string; readonly unit: string };
  readonly minimumOrderQuantity?: number;
}

export type MaterialDemandQuantity =
  | { readonly state: "ready"; readonly requiredQuantity: string; readonly orderPacks: string | null }
  | { readonly state: "unavailable"; readonly message: string };

export interface MaterialUnitSnapshot {
  readonly id: string;
  readonly name: string;
  readonly code: string;
  readonly decimalScale: number;
  readonly dimension?: string;
  readonly baseFactor?: string;
}
export type MaterialQualitySnapshot = NonNullable<z.infer<typeof materialItemDetailsSchema>["quality"]>;

export interface MaterialDemandSnapshot {
  readonly materialSignoffItemKey?: string;
  readonly approvedMaterialDeliveryDate?: string;
  readonly approvedMaterialVendorId?: string;
  readonly approvedMaterialUnitPricePaise?: number;
  readonly materialItemId: string;
  readonly revisionId: string;
  readonly specificationDefinitionId: string | null;
  readonly description: string;
  readonly brandName?: string;
  readonly materialTypeName?: string;
  readonly specification?: readonly { readonly label: string; readonly value: string; readonly unit?: string }[];
  readonly approvedWorkQuantity: string;
  readonly workUomId: string;
  readonly unitsPerWorkUnit: string;
  readonly materialUnit: string;
  readonly requiredQuantity: string;
  readonly packSize: string | null;
  readonly packQuantity: string | null;
  readonly materialUnitSnapshot?: MaterialUnitSnapshot;
  readonly packUnitSnapshot?: MaterialUnitSnapshot;
  readonly qualityRequirements?: MaterialQualitySnapshot;
  readonly orderPacks: string | null;
  readonly verificationBeforeDelivery: boolean;
  readonly verificationAfterDelivery: boolean;
  readonly verificationPolicyVersion?: 1;
  readonly beforeDeliveryResponsibleRoles?: readonly MaterialVerificationRole[];
  readonly afterDeliveryResponsibleRoles?: readonly MaterialVerificationRole[];
}

export interface MaterialDemandProjection {
  readonly snapshots: readonly MaterialDemandSnapshot[];
  readonly issues: readonly string[];
}

export function calculateMaterialDemand(input: MaterialDemandInput): MaterialDemandQuantity {
  const { workQuantity, workUomId, consumption, packQuantity, minimumOrderQuantity = 1 } = input;
  if (!workUomId || workUomId !== consumption.workUomId) {
    return { state: "unavailable", message: "The Work unit does not match the saved consumption rule." };
  }
  if (packQuantity && packQuantity.unit !== consumption.materialUnit) {
    return { state: "unavailable", message: "The pack unit does not match the material consumption unit." };
  }
  try {
    const workScale = workQuantity.split(".")[1]?.length ?? 0;
    const consumptionScale = consumption.unitsPerWorkUnit.split(".")[1]?.length ?? 0;
    const scale = workScale + consumptionScale;
    const work = parseScaledDecimal(workQuantity, workScale);
    const rate = parseScaledDecimal(consumption.unitsPerWorkUnit, consumptionScale);
    if (work <= 0n || rate <= 0n) throw new Error("Expected a positive Work quantity and consumption rate.");
    const requirement = work * rate;
    const divisor = 10n ** BigInt(scale);
    const fraction = scale ? (requirement % divisor).toString().padStart(scale, "0").replace(/0+$/u, "") : "";
    const requiredQuantity = fraction ? `${requirement / divisor}.${fraction}` : (requirement / divisor).toString();
    if (!packQuantity) return { state: "ready", requiredQuantity, orderPacks: null };
    const packScale = packQuantity.quantity.split(".")[1]?.length ?? 0;
    const commonScale = Math.max(scale, packScale);
    const pack = parseScaledDecimal(packQuantity.quantity, packScale) * 10n ** BigInt(commonScale - packScale);
    if (pack <= 0n || !Number.isSafeInteger(minimumOrderQuantity) || minimumOrderQuantity < 1) {
      throw new Error("Expected a positive pack size and a whole-pack minimum.");
    }
    const demand = requirement * 10n ** BigInt(commonScale - scale);
    const packs = (demand + pack - 1n) / pack;
    return { state: "ready", requiredQuantity,
      orderPacks: (packs >= BigInt(minimumOrderQuantity) ? packs : BigInt(minimumOrderQuantity)).toString() };
  } catch {
    return { state: "unavailable", message: "The quantity, rate or pack size is outside the supported precision." };
  }
}

export type VendorMaterialRequirement = Pick<MaterialDemandSnapshot,
  "description" | "brandName" | "materialTypeName" | "specification" | "requiredQuantity" | "materialUnit" | "packSize" | "orderPacks" | "verificationBeforeDelivery" | "verificationAfterDelivery"> & { quoteKey?: string };

export function vendorMaterialRequirements(snapshots: readonly MaterialDemandSnapshot[] | undefined): VendorMaterialRequirement[] | undefined {
  return snapshots?.map(snapshot => ({
    ...(snapshot.materialSignoffItemKey ? { quoteKey: snapshot.materialSignoffItemKey } : {}),
    description: snapshot.description,
    ...(snapshot.brandName ? { brandName: snapshot.brandName } : {}),
    ...(snapshot.materialTypeName ? { materialTypeName: snapshot.materialTypeName } : {}),
    ...(snapshot.specification?.length ? { specification: snapshot.specification } : {}),
    requiredQuantity: snapshot.requiredQuantity,
    materialUnit: snapshot.materialUnit,
    packSize: snapshot.packSize,
    orderPacks: snapshot.orderPacks,
    verificationBeforeDelivery: snapshot.verificationBeforeDelivery,
    verificationAfterDelivery: snapshot.verificationAfterDelivery
  }));
}
