import type { MaterialVerificationRole } from "./materialDetails";
export { MATERIAL_VERIFICATION_ROLES, MATERIAL_VERIFICATION_ROLE_LABELS, type MaterialVerificationRole } from "./materialDetails";

export type MaterialSpecificationFieldKind = "text" | "decimal" | "choice" | "boolean" | "multi_choice" | "date" | "measurement" | "file";

export interface MaterialSpecificationField {
  readonly id: string;
  readonly label: string;
  readonly kind: MaterialSpecificationFieldKind;
  readonly required: boolean;
  readonly helpText?: string;
  readonly displayOrder?: number;
  readonly active?: boolean;
  readonly scope?: "material" | "brand";
  readonly unit?: string;
  readonly minimum?: string;
  readonly maximum?: string;
  readonly choices?: readonly { readonly id: string; readonly label: string }[];
  readonly groupLabel?: string;
  readonly groupOrder?: number;
  readonly defaultValue?: MaterialSpecificationValue;
  readonly decimalPrecision?: number;
  readonly minimumLength?: number;
  readonly maximumLength?: number;
  readonly pattern?: string;
  readonly allowCustomValues?: boolean;
}

export interface MaterialSpecificationDefinition {
  readonly id: string;
  readonly materialTypeId: string;
  readonly categoryId?: string;
  readonly revisionNumber: number;
  readonly version: number;
  readonly status: "draft" | "active" | "retired";
  readonly fields: readonly MaterialSpecificationField[];
  readonly mappings?: readonly MaterialSpecificationMapping[];
  readonly updatedAt: string;
}

export interface MaterialSpecificationMapping {
  readonly fieldId: string;
  readonly required?: boolean;
  readonly unit?: string;
  readonly choiceIds?: readonly string[];
  readonly defaultValue?: MaterialSpecificationValue | null;
  readonly scope?: "material" | "brand";
  readonly displayOrder?: number;
}

export type MaterialSpecificationCommand =
  | { readonly action: "save_draft"; readonly expectedVersion: number; readonly categoryId?: string; readonly fields: readonly MaterialSpecificationField[] }
  | { readonly action: "save_mapping"; readonly expectedVersion: number; readonly categoryId: string; readonly mappings: readonly MaterialSpecificationMapping[] }
  | { readonly action: "activate" | "retire"; readonly definitionId: string; readonly expectedVersion: number };

export interface MaterialSpecificationList {
  readonly items: readonly MaterialSpecificationDefinition[];
}

/** Decimal values and quantities are canonical strings. Choice values are stable choice IDs. */
export type MaterialSpecificationValue = string | boolean | readonly string[];

export interface MaterialSpecificationValues {
  readonly definitionId: string;
  readonly values: Readonly<Record<string, MaterialSpecificationValue>>;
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
  readonly beforeDeliveryResponsibleRoles?: readonly MaterialVerificationRole[];
  readonly afterDeliveryResponsibleRoles?: readonly MaterialVerificationRole[];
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
