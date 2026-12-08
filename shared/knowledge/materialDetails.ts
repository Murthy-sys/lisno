import type { KnowledgeTechnicalDetails } from "./knowledgeTechnicalSpecifications";

export type MaterialTechnicalDetails = Omit<KnowledgeTechnicalDetails, "productModel" | "productCode" | "datasheet">;

export const MATERIAL_VERIFICATION_ROLES = ["designer", "procurement", "site_manager", "super_admin"] as const;
export type MaterialVerificationRole = (typeof MATERIAL_VERIFICATION_ROLES)[number];

export const MATERIAL_VERIFICATION_ROLE_LABELS: Record<MaterialVerificationRole, string> = {
  designer: "Designer",
  procurement: "Procurement",
  site_manager: "Project Manager",
  super_admin: "Super Admin"
};

export type MaterialUnitPurpose = "work" | "material" | "pack";

export interface MaterialUnitOption {
  id: string;
  name: string;
  code: string;
  decimalScale: number;
  purposes?: readonly MaterialUnitPurpose[];
  dimension?: string;
  baseFactor?: string;
}

export interface MaterialNameOption {
  id: string;
  name: string;
  categoryId: string;
  materialTypeId: string;
}

export interface MaterialProductDetails {
  code?: string;
  model?: string;
  sizes?: string[];
  finishes?: string[];
  variants?: string[];
  catalogueId?: string;
  datasheetId?: string;
  warrantyMonths?: number;
}

export interface MaterialCommercialDetails {
  referencePricePaise?: number;
  priceBasis?: "per_pack" | "per_unit";
  gstBps?: number;
  preferredVendorId?: string;
  alternativeVendorIds?: string[];
  validFrom?: string;
  validTo?: string;
  paymentTerms?: string;
}

export interface MaterialQualityDetails {
  sampleRequired?: boolean;
  sampleApprovalRequired?: boolean;
  inspectionRequired?: boolean;
  inspectionParameters?: string[];
  acceptanceCriteria?: string;
  tolerance?: string;
  warrantyRequired?: boolean;
  warrantyMonths?: number;
  replacementPolicy?: string;
  requiredDocuments?: string[];
}

export interface MaterialDeliveryDetails {
  conditions?: string;
  instructions?: string;
  location?: string;
  storage?: string;
}

export interface MaterialConfigurationDetails {
  technicalDetails?: MaterialTechnicalDetails;
  materialId?: string;
  categoryId?: string;
  sku?: string;
  materialUnitId?: string;
  packUnitId?: string;
  imageId?: string;
  leadTimeDays?: number;
  product?: MaterialProductDetails;
  commercial?: MaterialCommercialDetails;
  quality?: MaterialQualityDetails;
  delivery?: MaterialDeliveryDetails;
}
