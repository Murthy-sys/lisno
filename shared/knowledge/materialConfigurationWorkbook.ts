import type { KnowledgeMaterialConfiguration, KnowledgeMaterialItem } from "./knowledgeTypes";
import type { MaterialConfigurationDetails, MaterialVerificationRole } from "./materialDetails";

export const MATERIAL_WORKBOOK_MAX_ROWS = 100;
export const MATERIAL_WORKBOOK_MAX_SPECIFICATION_ROWS = 5_000;
export const MATERIAL_WORKBOOK_MATERIAL_SHEET = "Material Configuration";
export const MATERIAL_WORKBOOK_SPECIFICATION_SHEET = "Material Specifications";
export const MATERIAL_WORKBOOK_MASTER_SHEET = "Specification Master";
export const MATERIAL_WORKBOOK_INSTRUCTIONS_SHEET = "Instructions & Reference";
export const MATERIAL_WORKBOOK_ROW_ID_COLUMN = "Material Row ID";
export const MATERIAL_WORKBOOK_SPECIFICATION_HEADERS = [
  MATERIAL_WORKBOOK_ROW_ID_COLUMN, "Specification", "Value", "Unit", "Brand", "Product Code"
] as const;
export const MATERIAL_WORKBOOK_MASTER_HEADERS = [
  "Material Category", "Material Type", "Version", "Group", "Specification Key", "Label", "Scope", "Format",
  "Allowed Values", "Unit", "Required"
] as const;
export const MATERIAL_WORKBOOK_HEADER_ROW = 5;
/** Main-sheet technical columns in material-form order; keys remain stable on import. */
export const MATERIAL_WORKBOOK_TECHNICAL_COLUMNS = [
  { key: "length", label: "Length", unitLabel: "Length unit" },
  { key: "width", label: "Width", unitLabel: "Width unit" },
  { key: "height", label: "Height", unitLabel: "Height unit" },
  { key: "thickness", label: "Thickness", unitLabel: "Thickness unit" },
  { key: "diameter", label: "Diameter", unitLabel: "Diameter unit" },
  { key: "weight", label: "Weight", unitLabel: "Weight unit" },
  { key: "technicalRating", label: "Technical Rating", unitLabel: "Technical Rating unit" },
  { key: "warrantyPeriod", label: "Warranty Period", unitLabel: "Warranty Period unit" },
  { key: "colour", label: "Colour" },
  { key: "finish", label: "Finish" },
  { key: "materialGrade", label: "Material Grade" },
  { key: "materialComposition", label: "Material Composition" }
] as const;
export const MATERIAL_WORKBOOK_TECHNICAL_HEADERS = MATERIAL_WORKBOOK_TECHNICAL_COLUMNS.flatMap(
  field => "unitLabel" in field ? [field.label, field.unitLabel] : [field.label]
);
export const MATERIAL_WORKBOOK_MAX_COMMAND_BYTES = 290 * 1024;

export const MATERIAL_WORKBOOK_FIELDS = [
  "description", "brandId", "materialTypeId", "packSize", "minimumOrderQuantity",
  "verificationBeforeDelivery", "verificationAfterDelivery", "leadTime", "stockCheckRequired",
  "packQuantity", "specification"
] as const;

export const MATERIAL_WORKBOOK_EXTENDED_HEADERS = [
  "Material Name",
  "Material Category",
  "Material Code",
  "Material Unit",
  "Pack Unit",
  "Material Image Reference",
  "Lead Time Days",
  "Before Delivery Responsible Roles",
  "After Delivery Responsible Roles",
  "Brand Products"
] as const;

export type MaterialWorkbookSpecificationValue = string | boolean | string[];
export type MaterialWorkbookSpecificationValues = Record<string, MaterialWorkbookSpecificationValue>;

export interface MaterialWorkbookNamedSpecification {
  readonly specification: string;
  readonly value: MaterialWorkbookSpecificationValue;
  readonly unit?: string;
  readonly brand?: string;
  readonly productCode?: string;
  /** Export display metadata only; not part of an import command. */
  readonly attachmentFilename?: string;
}

export interface MaterialWorkbookSpecificationRow extends MaterialWorkbookNamedSpecification {
  readonly row: number;
  /** Omitted for legacy linked-sheet rows; column entries use the material row number. */
  readonly source?: "material_column";
}

export interface MaterialWorkbookTemplateReference {
  readonly materialCategory?: string;
  readonly materialType: string;
  readonly version?: number;
  readonly group?: string;
  readonly key: string;
  readonly label: string;
  readonly scope: "material" | "brand";
  readonly format: string;
  readonly allowedValues?: readonly string[];
  readonly allowCustomValues?: boolean;
  readonly unit?: string;
  readonly required: boolean;
}

/** Current new-item field sets, separate from saved-item export definitions. */
export interface MaterialWorkbookTemplateType {
  readonly materialTypeId: string;
  readonly materialType: string;
  readonly materialCategoryId?: string;
  readonly materialCategory?: string;
  readonly specificationReferences: readonly MaterialWorkbookTemplateReference[];
}

type MaterialDetails = MaterialConfigurationDetails;
type MaterialWorkbookCommercial = Omit<NonNullable<MaterialDetails["commercial"]>, "preferredVendorId" | "alternativeVendorIds"> & {
  preferredVendorName?: string;
  alternativeVendorNames?: string[];
};

export type MaterialWorkbookDetails = Pick<MaterialDetails, "sku" | "imageId" | "leadTimeDays" | "product" | "quality" | "delivery" | "technicalDetails"> & {
  commercial?: MaterialWorkbookCommercial;
};

export interface MaterialWorkbookBrandProduct {
  product?: MaterialDetails["product"];
  specificationByLabel?: MaterialWorkbookSpecificationValues;
}

export type MaterialWorkbookField = (typeof MATERIAL_WORKBOOK_FIELDS)[number];
export type MaterialWorkbookValues = {
  [Field in MaterialWorkbookField]?: KnowledgeMaterialConfiguration[Field] | null;
} & {
  brandName?: string;
  materialTypeName?: string;
  specificationByLabel?: MaterialWorkbookSpecificationValues;
  materialName?: string;
  materialCategoryName?: string;
  materialUnitName?: string;
  packUnitName?: string;
  /** Numeric pack contents quantity; its unit is resolved from Material Unit. */
  packQuantityAmount?: string;
  beforeDeliveryResponsibleRoles?: MaterialVerificationRole[];
  afterDeliveryResponsibleRoles?: MaterialVerificationRole[];
  details?: MaterialWorkbookDetails;
  brandProducts?: Record<string, MaterialWorkbookBrandProduct>;
};

export interface MaterialWorkbookRevision {
  readonly revisionId: string;
  readonly expectedVersion: number;
}

export interface MaterialWorkbookExport extends MaterialWorkbookRevision {
  readonly items: readonly (Pick<KnowledgeMaterialItem, "id"> & MaterialWorkbookValues & {
    readonly specifications?: readonly MaterialWorkbookNamedSpecification[];
  })[];
  readonly specificationReferences?: readonly MaterialWorkbookTemplateReference[];
  readonly templateTypes?: readonly MaterialWorkbookTemplateType[];
}

export interface MaterialWorkbookRow {
  readonly row: number;
  readonly operation: "add" | "update";
  readonly id?: string;
  readonly values: MaterialWorkbookValues;
  readonly specificationRows?: readonly MaterialWorkbookSpecificationRow[];
}

export interface MaterialWorkbookCommand extends MaterialWorkbookRevision {
  readonly rows: readonly MaterialWorkbookRow[];
}

export interface MaterialWorkbookIssue {
  readonly row: number | null;
  readonly sheet?: typeof MATERIAL_WORKBOOK_MATERIAL_SHEET | typeof MATERIAL_WORKBOOK_SPECIFICATION_SHEET |
    typeof MATERIAL_WORKBOOK_MASTER_SHEET | typeof MATERIAL_WORKBOOK_INSTRUCTIONS_SHEET;
  readonly materialRow?: number;
  readonly column?: string;
  readonly message: string;
}

export interface MaterialWorkbookNewMaster {
  readonly kind: "material_category" | "material_type" | "brand" | "material_name" | "unit";
  readonly name: string;
  readonly categoryName?: string;
  readonly materialTypeName?: string;
  readonly purposes?: readonly ("material" | "pack")[];
}

export interface MaterialWorkbookPreview {
  readonly newMasters?: readonly MaterialWorkbookNewMaster[];
  readonly issues: readonly MaterialWorkbookIssue[];
  readonly rows?: readonly {
    readonly row: number;
    readonly operation: "add" | "update" | "ignore";
    readonly id?: string;
    readonly description?: string;
    readonly brandName?: string;
  }[];
  readonly previewToken: string | null;
}

export interface MaterialWorkbookApply extends MaterialWorkbookCommand {
  readonly previewToken: string;
  readonly idempotencyKey: string;
}

export interface MaterialWorkbookApplyResult {
  readonly appliedCount: number;
}

export interface MaterialWorkbookHistory {
  readonly items: readonly {
    readonly batchId: string;
    readonly appliedCount: number;
    readonly actorName?: string;
    readonly appliedAt: string;
  }[];
}

export interface MaterialCataloguePath {
  readonly mainBasket: string;
  readonly subBasket: string;
  readonly mainLine: string;
}

export interface MaterialCatalogueRow extends MaterialWorkbookRow, MaterialCataloguePath {
  readonly revisionId?: string;
  readonly expectedVersion?: number;
}

export interface MaterialCatalogueCommand {
  readonly rows: readonly MaterialCatalogueRow[];
}

export interface MaterialCatalogueApply extends MaterialCatalogueCommand {
  readonly previewToken: string;
  readonly idempotencyKey: string;
}

export interface MaterialCatalogueExport {
  readonly hierarchy?: readonly MaterialCatalogueHierarchyEntry[];
  readonly lines: readonly (MaterialCataloguePath & MaterialWorkbookExport)[];
  readonly specificationReferences?: readonly MaterialWorkbookTemplateReference[];
  readonly templateTypes?: readonly MaterialWorkbookTemplateType[];
}

export interface MaterialCatalogueHierarchyEntry extends MaterialCataloguePath, MaterialWorkbookRevision {
  readonly mainBasketId: string;
  readonly subBasketId: string;
  readonly mainLineId: string;
}
