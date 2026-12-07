export type MaterialSpecificationFieldKind = "text" | "decimal" | "choice" | "boolean";

export interface MaterialSpecificationField {
  readonly id: string;
  readonly label: string;
  readonly kind: MaterialSpecificationFieldKind;
  readonly required: boolean;
  readonly unit?: string;
  readonly minimum?: string;
  readonly maximum?: string;
  readonly choices?: readonly { readonly id: string; readonly label: string }[];
}

export interface MaterialSpecificationDefinition {
  readonly id: string;
  readonly materialTypeId: string;
  readonly revisionNumber: number;
  readonly version: number;
  readonly status: "draft" | "active" | "retired";
  readonly fields: readonly MaterialSpecificationField[];
  readonly updatedAt: string;
}

export type MaterialSpecificationCommand =
  | { readonly action: "save_draft"; readonly expectedVersion: number; readonly fields: readonly MaterialSpecificationField[] }
  | { readonly action: "activate" | "retire"; readonly definitionId: string; readonly expectedVersion: number };

export interface MaterialSpecificationList {
  readonly items: readonly MaterialSpecificationDefinition[];
}

/** Decimal values and quantities are canonical strings. Choice values are stable choice IDs. */
export interface MaterialSpecificationValues {
  readonly definitionId: string;
  readonly values: Readonly<Record<string, string | boolean>>;
}

export interface MaterialPackQuantity {
  readonly quantity: string;
  readonly unit: string;
}

export interface MaterialConsumptionRule {
  readonly workUomId: string;
  readonly unitsPerWorkUnit: string;
  readonly materialUnit: string;
}

export interface VendorMaterialRequirement {
  quoteKey?: string;
  readonly description: string;
  readonly brandName?: string;
  readonly materialTypeName?: string;
  readonly specification?: readonly { readonly label: string; readonly value: string; readonly unit?: string }[];
  readonly requiredQuantity: string;
  readonly materialUnit: string;
  readonly packSize: string | null;
  readonly orderPacks: string | null;
  readonly verificationBeforeDelivery: boolean;
  readonly verificationAfterDelivery: boolean;
}

export interface MaterialDemandSnapshot extends VendorMaterialRequirement {
  readonly materialItemId: string;
  readonly revisionId: string;
  readonly specificationDefinitionId: string | null;
  readonly approvedWorkQuantity: string;
  readonly workUomId: string;
  readonly unitsPerWorkUnit: string;
  readonly packQuantity: string | null;
}

export interface MaterialDemandProjection {
  readonly snapshots: readonly MaterialDemandSnapshot[];
  readonly issues: readonly string[];
}
