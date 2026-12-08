import { materialVendorPriceUpsertSchema, type MaterialVendorPricingService } from "../services/material-vendor-pricing.service.js";
import { KNOWLEDGE_MODE_CONFIGURATION_SCOPES } from "../domain/ai-estimator-knowledge-mode-tiers.js";
import { Router, type RequestHandler } from "express";
import { z } from "zod";
import { knowledgeMaterialUpdateSchema, knowledgeMaterialOptionCreateSchema, knowledgeMaterialOptionListSchema, materialSpecificationCommandSchema, knowledgeMaterialConsumptionUpdateSchema, knowledgeMaterialTypeLabelUpdateSchema, materialNameCreateSchema, materialNameListSchema, materialUnitMetadataSchema } from "../domain/ai-estimator-knowledge-material.js";
import { inHouseScopeSchema, marginPreviewSchema, marginDefaultsSchema, marginApprovalSchema, marginEditsSchema } from "./knowledge-margin-decision-schemas.js";

import { KNOWLEDGE_CUSTOM_DISCOUNT_MESSAGE, type CalculateKnowledgePreviewInput } from "../domain/ai-estimator-knowledge-calculation.js";
import { KNOWLEDGE_PMC_MAX_IMPACT_BPS } from "../domain/ai-estimator-knowledge-mode-calculation.js";
import {
  AI_ESTIMATOR_KNOWLEDGE_QUALITY_CONTROL_OPTION_KINDS,
  AI_ESTIMATOR_KNOWLEDGE_QUALITY_CONTROL_OPTION_NAME_MAX_LENGTH
} from "../domain/ai-estimator-knowledge-quality-control-option.js";
import {
  AI_ESTIMATOR_KNOWLEDGE_DURATION_UNITS,
  AI_ESTIMATOR_KNOWLEDGE_ITEM_STATUSES,
  AI_ESTIMATOR_KNOWLEDGE_MASTER_STATUSES,
  AI_ESTIMATOR_KNOWLEDGE_SECTION_APPLICABILITY,
  AI_ESTIMATOR_KNOWLEDGE_SECTION_KEYS,
  AI_ESTIMATOR_KNOWLEDGE_TAX_TREATMENTS,
  AI_ESTIMATOR_KNOWLEDGE_VERSION_STATUSES,
  type KnowledgeSectionKey
} from "../domain/ai-estimator-knowledge.js";
import {
  validateKnowledgeSectionPayload,
  validateSharedQualityChecklistForSave
} from "../domain/ai-estimator-knowledge-validation.js";
import { AiEstimatorKnowledgeSectionModel } from "../models/AiEstimatorKnowledgeSection.js";
import { AiEstimatorKnowledgeUomModel } from "../models/AiEstimatorKnowledgeUom.js";
import { hasPermission } from "../domain/authorization.js";
import type { createMaterialConfigurationAttachments } from "../services/material-configuration-attachments.service.js";
import { publicMaterialDetails } from "../services/ai-estimator-knowledge-material-details.service.js";
import { authenticate } from "../middleware/auth.js";
import { requireOperation } from "../middleware/authorization.js";
import { ApiError } from "../middleware/errors.js";
import { validateBody, validateQuery } from "../middleware/validate.js";
import type { AiEstimatorKnowledgeContextService } from "../services/ai-estimator-knowledge-context.service.js";
import type { AiEstimatorKnowledgeItemService } from "../services/ai-estimator-knowledge-item.service.js";
import type { AiEstimatorKnowledgeQualityControlOptionService } from "../services/ai-estimator-knowledge-quality-control-option.service.js";
import type { AiEstimatorKnowledgeSpecificationItemNameService } from "../services/ai-estimator-knowledge-specification-item-name.service.js";
import type {
  AiEstimatorKnowledgeMasterType,
  AiEstimatorKnowledgeReferenceService
} from "../services/ai-estimator-knowledge-reference.service.js";
import {
  materialCatalogueApplySchema,
  materialCatalogueCommandSchema,
  materialWorkbookApplySchema,
  materialWorkbookCommandSchema,
  type MaterialConfigurationWorkbookService
} from "../services/material-configuration-workbook.service.js";
import type { AuthService } from "../services/auth.service.js";
import type { AuditService } from "../services/audit.service.js";
import { materialWorkbookReferencePdf } from "../services/material-workbook-reference-pdf.js";
import { materialMasterOptionCreateSchema, materialMasterOptionSearchSchema, materialMasterOptionUpdateSchema } from "../domain/material-master-options.js";
import { listMaterialSpecificationMasters, materialSpecificationMasterCommand, materialSpecificationMasterQuery, writeMaterialSpecificationMaster } from "../services/material-specification-master.service.js";
import { procurementVendorClassificationCommandSchema, procurementVendorProfileSchema } from "../services/procurement-vendor-profile.js";

const stableIdSchema = z.string().trim().min(1).max(128);
const shortTextSchema = z.string().trim().min(1).max(240);
const qualityControlOptionNameSchema = z.string().transform((value) =>
  value.normalize("NFKC").trim().replace(/\s+/gu, " ")
).pipe(z.string().min(1).max(AI_ESTIMATOR_KNOWLEDGE_QUALITY_CONTROL_OPTION_NAME_MAX_LENGTH));
const qualityControlOptionListQuerySchema = z.object({
  kind: z.enum(AI_ESTIMATOR_KNOWLEDGE_QUALITY_CONTROL_OPTION_KINDS)
}).strict();
const qualityControlOptionCreateSchema = z.object({
  kind: z.enum(AI_ESTIMATOR_KNOWLEDGE_QUALITY_CONTROL_OPTION_KINDS),
  name: qualityControlOptionNameSchema
}).strict();
const optionalDescriptionSchema = z.string().trim().min(1).max(4_000).nullable().optional();
const expectedVersionSchema = z.number().int().min(1);
const basketQualityUpdateSchema = z.object({
  expectedVersion: expectedVersionSchema,
  parameters: z.array(z.record(z.string(), z.unknown())).max(200)
}).strict().superRefine((value, context) => {
  for (const issue of validateSharedQualityChecklistForSave(value.parameters)) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: issue.path.replace(/^payload\./u, "").split("."), message: issue.message });
  }
});
const displayOrderSchema = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
const paginationFields = {
  limit: z.coerce.number().int().min(1).max(100).default(20),
  offset: z.coerce.number().int().min(0).default(0)
} as const;
const specificationItemNameListQuerySchema = z.object({
  search: z.string().max(240).optional(),
  checkName: z.string().max(240).refine(value => value.normalize("NFKC").trim().length > 0).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  offset: z.coerce.number().int().min(0).max(Number.MAX_SAFE_INTEGER).default(0)
}).strict();
const includeArchivedSchema = z
  .enum(["true", "false"])
  .transform((value) => value === "true")
  .optional();
const canonicalDecimalSchema = z
  .string()
  .min(1)
  .max(64)
  .regex(/^(?:0|[1-9]\d*)(?:\.\d+)?$/u, "Expected a canonical nonnegative decimal string.");

const basketListQuerySchema = z
  .object({
    ...paginationFields,
    search: z.string().trim().min(1).max(240).optional(),
    status: z.enum(AI_ESTIMATOR_KNOWLEDGE_MASTER_STATUSES).optional(),
    includeArchived: includeArchivedSchema
  })
  .strict();

const basketCreateSchema = z
  .object({
    name: shortTextSchema,
    description: optionalDescriptionSchema,
    displayOrder: displayOrderSchema.optional(),
    status: z.enum(["active", "inactive"]).optional()
  })
  .strict();

const basketUpdateSchema = z
  .object({
    expectedVersion: expectedVersionSchema,
    name: shortTextSchema.optional(),
    description: z.string().trim().min(1).max(4_000).nullable().optional(),
    displayOrder: displayOrderSchema.optional(),
    status: z.enum(["active", "inactive"]).optional()
  })
  .strict()
  .refine(
    ({ expectedVersion: _expectedVersion, ...changes }) =>
      Object.values(changes).some((value) => value !== undefined),
    { message: "At least one Basket field must be changed." }
  );

const archiveSchema = z
  .object({
    expectedVersion: expectedVersionSchema,
    reason: z.string().trim().min(1).max(1_000)
  })
  .strict();

const permanentDeleteBasketSchema = z
  .object({
    expectedVersion: expectedVersionSchema,
    confirmationName: z.string().min(1).max(240),
    reason: z.string().trim().min(1).max(1_000)
  })
  .strict();

const expectedVersionCommandSchema = z
  .object({
    expectedVersion: expectedVersionSchema,
    reason: z.string().trim().min(1).max(1_000).optional()
  })
  .strict();

const draftSubBasketGuardSchema = z.object({
  subBasketId: stableIdSchema,
  expectedVersion: expectedVersionSchema
}).strict();

const draftItemGuardSchema = z.object({
  basketId: stableIdSchema,
  subBasketId: z.null()
}).strict();

const exclusiveDraftGuard = (input: { draftSubBasketGuard?: unknown; draftItemGuard?: unknown }) =>
  input.draftSubBasketGuard === undefined || input.draftItemGuard === undefined;
const exclusiveDraftGuardIssue = {
  message: "Provide either a Draft Sub Basket guard or a Draft item guard, not both.",
  path: ["draftItemGuard"]
};

const mainLineListQuerySchema = z
  .object({
    ...paginationFields,
    search: z.string().trim().min(1).max(240).optional(),
    includeArchived: includeArchivedSchema
  })
  .strict();

const mainLineCreateSchema = z
  .object({
    itemType: z.enum(["main_line", "temporary"]).optional(),
    subBasketId: stableIdSchema.optional(),
    subBasketName: shortTextSchema.optional(),
    name: shortTextSchema,
    description: optionalDescriptionSchema,
    displayOrder: displayOrderSchema.optional()
  })
  .strict()
  .refine(({ subBasketId, subBasketName }) => subBasketId === undefined || subBasketName === undefined, {
    message: "Provide either a Sub Basket name or ID, not both.",
    path: ["subBasketName"]
  });

const mainLineUpdateSchema = z
  .object({
    estimationVisibility: z.enum(["internal", "external"]).optional(),
    expectedVersion: expectedVersionSchema,
    name: shortTextSchema.optional(),
    description: z.string().trim().min(1).max(4_000).nullable().optional(),
    displayOrder: displayOrderSchema.optional(),
    draftSubBasketGuard: draftSubBasketGuardSchema.optional(),
    draftItemGuard: draftItemGuardSchema.optional()
  })
  .strict()
  .refine(
    ({ expectedVersion: _expectedVersion, draftSubBasketGuard: _draftSubBasketGuard, draftItemGuard: _draftItemGuard, ...changes }) =>
      Object.values(changes).some((value) => value !== undefined),
    { message: "At least one Main Line field must be changed." }
  )
  .refine(exclusiveDraftGuard, exclusiveDraftGuardIssue);

const mainLineDeleteSchema = z.object({
  expectedVersion: expectedVersionSchema,
  reason: z.string().trim().min(1).max(1_000),
  draftSubBasketGuard: draftSubBasketGuardSchema.optional(),
  draftItemGuard: draftItemGuardSchema.optional()
}).strict().refine(exclusiveDraftGuard, exclusiveDraftGuardIssue);

const subBasketUpdateSchema = z.object({
  expectedVersion: expectedVersionSchema,
  name: shortTextSchema,
  managementContext: z.literal("configuration").optional()
}).strict();

const subBasketDeleteSchema = z.object({
  expectedVersion: expectedVersionSchema,
  confirmationName: z.string().min(1).max(240),
  reason: z.string().trim().min(1).max(1_000),
  impactToken: z.string().regex(/^[a-f0-9]{64}$/u),
  draftOnly: z.literal(true).optional()
}).strict();

const itemListQuerySchema = z
  .object({
    ...paginationFields,
    search: z.string().trim().min(1).max(240).optional(),
    basketId: stableIdSchema.optional(),
    status: z.enum(AI_ESTIMATOR_KNOWLEDGE_ITEM_STATUSES).optional(),
    priorityId: stableIdSchema.optional(),
    modeId: stableIdSchema.optional(),
    surfaceId: stableIdSchema.optional(),
    uomId: stableIdSchema.optional(),
    vendorId: stableIdSchema.optional()
  })
  .strict();

const revisionCreateSchema = z
  .object({
    expectedVersion: expectedVersionSchema,
    reason: z.string().trim().min(1).max(1_000).optional()
  })
  .strict();

const modeTierQuerySchema = z.object({ modeTier: z.enum(KNOWLEDGE_MODE_CONFIGURATION_SCOPES).optional() }).strict();

function parseModeTierQuery(query: unknown) {
  const parsed = modeTierQuerySchema.safeParse(query);
  if (!parsed.success) throw new ApiError(400, "VALIDATION_ERROR", "Select a valid Mode tier.", { modeTier: "Expected default Mode, Signature, Premium or Functional." });
  return parsed.data.modeTier;
}

const sectionUpdateSchema = z
  .object({
    expectedVersion: expectedVersionSchema,
    expectedAggregateVersion: expectedVersionSchema.optional(),
    applicability: z.enum(AI_ESTIMATOR_KNOWLEDGE_SECTION_APPLICABILITY).optional(),
    modeTier: z.enum(KNOWLEDGE_MODE_CONFIGURATION_SCOPES).optional(),
    marginEdits: marginEditsSchema.optional(),
    payload: z.record(z.string(), z.unknown())
  })
  .strict();

const tierDescriptionInitializationSchema = z.object({
  expectedVersion: expectedVersionSchema,
  expectedAggregateVersion: expectedVersionSchema
}).strict();

const activationSchema = z
  .object({
    expectedVersion: expectedVersionSchema,
    reason: z.string().trim().min(1).max(1_000).optional()
  })
  .strict();

const duplicateSchema = z
  .object({
    expectedVersion: expectedVersionSchema,
    reason: z.string().trim().min(1).max(1_000).optional(),
    name: shortTextSchema.optional()
  })
  .strict();

const commonMasterFields = {
  code: z.string().trim().min(1).max(64),
  name: shortTextSchema,
  description: optionalDescriptionSchema,
  displayOrder: displayOrderSchema.optional(),
  status: z.enum(["active", "inactive"]).optional()
} as const;

const commonMasterCreateSchema = z.object(commonMasterFields).strict();
const vendorSaveFields = { msmeCertificateUploadId: z.string().regex(/^[A-Za-z0-9_-]{1,128}$/u).optional(), idempotencyKey: z.string().regex(/^[A-Za-z0-9_-]{8,200}$/u).optional() };
function validateVendorCertificateCommand(input: { msmeCertificateUploadId?: string; idempotencyKey?: string; procurementProfile?: { msmeRegistered: boolean } }, context: z.RefinementCtx) {
  if (input.msmeCertificateUploadId !== undefined && (!input.procurementProfile?.msmeRegistered || !input.idempotencyKey)) {
    context.addIssue({ code: "custom", path: ["msmeCertificate"], message: "A certificate upload requires MSME Yes and a stable save identity." });
  }
}
const vendorCreateSchema = z.object({ ...commonMasterFields, ...vendorSaveFields, code: commonMasterFields.code.optional(), procurementProfile: procurementVendorProfileSchema.optional(), confirmPhysicalAddressVerification: z.boolean().optional() }).strict().superRefine(validateVendorCertificateCommand).superRefine((input, context) => {
  if (input.procurementProfile?.msmeRegistered && !input.msmeCertificateUploadId) context.addIssue({ code: "custom", path: ["msmeCertificate"], message: "Upload an MSME certificate before saving." });
});
const surfaceCreateSchema = z
  .object({
    code: commonMasterFields.code.optional(),
    name: commonMasterFields.name,
    description: commonMasterFields.description,
    displayOrder: commonMasterFields.displayOrder,
    status: commonMasterFields.status
  })
  .strict();
const uomCreateSchema = z
  .object({ ...commonMasterFields, code: commonMasterFields.code.optional(), decimalScale: z.number().int().min(0).max(3), ...materialUnitMetadataSchema.shape })
  .strict();
const taxVersionSchema = z
  .object({
    rateBps: z.number().int().min(0).max(100_000),
    treatment: z.enum(AI_ESTIMATOR_KNOWLEDGE_TAX_TREATMENTS),
    applicability: shortTextSchema,
    effectiveFrom: z.string().datetime({ offset: true }),
    effectiveTo: z.string().datetime({ offset: true }).nullable().optional(),
    status: z.enum(AI_ESTIMATOR_KNOWLEDGE_VERSION_STATUSES).default("draft")
  })
  .strict();
const taxVersionUpdateSchema = taxVersionSchema.extend({
  rolloverFromVersionId: stableIdSchema.optional()
});
const taxCreateSchema = z
  .object({ ...commonMasterFields, taxVersion: taxVersionSchema.optional() })
  .strict();

const commonMasterUpdateFields = {
  expectedVersion: expectedVersionSchema,
  code: z.string().trim().min(1).max(64).optional(),
  name: shortTextSchema.optional(),
  description: z.string().trim().min(1).max(4_000).nullable().optional(),
  displayOrder: displayOrderSchema.optional(),
  status: z.enum(["active", "inactive"]).optional()
} as const;
const commonMasterUpdateSchema = z
  .object(commonMasterUpdateFields)
  .strict()
  .refine(hasMasterChange, { message: "At least one reusable-value field must be changed." });
const vendorUpdateSchema = z.object({ ...commonMasterUpdateFields, ...vendorSaveFields, procurementProfile: procurementVendorProfileSchema.optional(), confirmPhysicalAddressVerification: z.boolean().optional() }).strict().refine(input => Object.entries(input).some(([key, value]) => key !== "expectedVersion" && key !== "idempotencyKey" && value !== undefined), { message: "At least one vendor field must be changed." }).superRefine(validateVendorCertificateCommand);
const surfaceUpdateSchema = z
  .object({ ...commonMasterUpdateFields })
  .strict()
  .refine(hasMasterChange, { message: "At least one reusable-value field must be changed." });
const uomUpdateSchema = z
  .object({ ...commonMasterUpdateFields, decimalScale: z.number().int().min(0).max(3).optional(), ...materialUnitMetadataSchema.shape })
  .strict()
  .refine(hasMasterChange, { message: "At least one reusable-value field must be changed." });
const taxUpdateSchema = z
  .object({ ...commonMasterUpdateFields, taxVersion: taxVersionUpdateSchema.optional() })
  .strict()
  .refine(hasMasterChange, { message: "At least one reusable-value field must be changed." });

function hasMasterChange(input: { expectedVersion: number } & Record<string, unknown>): boolean {
  return Object.entries(input).some(
    ([key, value]) => key !== "expectedVersion" && value !== undefined
  );
}

const modeCalculationSettingsSchema = z.object({
  baseRatePaise: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
  lowQuantityLimit: canonicalDecimalSchema,
  impactBps: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER - 10_000).optional(),
  minimumMarkupBps: z.number().int().min(0).max(9_999),
  startingMarkupBps: z.number().int().min(0).max(9_999)
}).strict().refine((value) => value.startingMarkupBps >= value.minimumMarkupBps, {
  path: ["startingMarkupBps"], message: "Starting gross margin must be at least the minimum gross margin and remain below 100%."
});

export const aiEstimatorKnowledgePreviewSchema = z
  .object({
    modeCalculationMarkupBasis: z.enum(["starting", "minimum"]).optional(),
    modeCalculationDiscountBps: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER - 10_000).optional(),
    modeCalculation: modeCalculationSettingsSchema.optional(),
    inHouseCalculation: z.object({
      labor: modeCalculationSettingsSchema,
      material: modeCalculationSettingsSchema
    }).strict().optional(),
    pmcCalculation: z.object({
      baseRatePaise: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
      lowQuantityLimit: canonicalDecimalSchema,
      impactBps: z.number().int().min(0).max(KNOWLEDGE_PMC_MAX_IMPACT_BPS).optional(),
      pmcMarginBps: z.number().int().min(1_000).max(2_000)
    }).strict().optional(),
    subVendorCalculation: z.object({
      baseRatePaise: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
      lowQuantityLimit: canonicalDecimalSchema,
      impactBps: z.number().int().min(0).max(KNOWLEDGE_PMC_MAX_IMPACT_BPS).optional(),
      subVendorMarginBps: z.number().int().min(0).max(9_500).refine((value) => value % 500 === 0, {
        message: "Lisno margin must be between 0% and 95%, in multiples of 5%."
      })
    }).strict().optional(),
    priceVersionId: stableIdSchema.nullable().optional(),
    taxVersionId: stableIdSchema.nullable().optional(),
    unitRatePaise: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER).nullable().optional(),
    quantityAdjustmentBps: z.number().int().min(0).max(10_000).nullable().optional(),
    quantity: canonicalDecimalSchema.nullable().optional(),
    quantityScale: z.number().int().min(0).max(18),
    wastageBps: z.number().int().min(0).nullable().optional(),
    taxRateBps: z.number().int().min(0).nullable().optional(),
    taxTreatment: z.enum(AI_ESTIMATOR_KNOWLEDGE_TAX_TREATMENTS).nullable().optional(),
    startMarginBps: z.number().int().min(0).max(9_999).nullable().optional(),
    bottomMarginBps: z.number().int().min(0).max(9_999).nullable().optional(),
    pmcMarkupBps: z.number().int().min(0).nullable().optional(),
    duration: z
      .object({
        productivity: canonicalDecimalSchema,
        productivityScale: z.number().int().min(0).max(18),
        unit: z.enum(AI_ESTIMATOR_KNOWLEDGE_DURATION_UNITS),
        minimum: canonicalDecimalSchema.nullable().optional(),
        maximum: canonicalDecimalSchema.nullable().optional()
      })
      .strict()
      .nullable()
      .optional()
  })
  .strict().refine((value) => (!value.modeCalculation && !value.inHouseCalculation && !value.pmcCalculation && !value.subVendorCalculation) || value.quantity != null, {
    path: ["quantity"], message: "A test quantity is required for Mode calculations."
  }).refine((value) => !value.modeCalculationMarkupBasis || Boolean(value.modeCalculation || value.inHouseCalculation || value.pmcCalculation || value.subVendorCalculation), {
    path: ["modeCalculation"], message: "Mode calculation settings are required when choosing a margin basis."
  }).refine((value) => !(value.modeCalculation && value.inHouseCalculation), {
    path: ["inHouseCalculation"], message: "Choose either an individual calculation or an In-house total."
  }).refine((value) => !value.pmcCalculation || (!value.modeCalculation && !value.inHouseCalculation && !value.subVendorCalculation), {
    path: ["pmcCalculation"], message: "PMC calculations cannot be combined with Execution calculations."
  }).refine((value) => !value.pmcCalculation || value.modeCalculationMarkupBasis === undefined, {
    path: ["modeCalculationMarkupBasis"], message: "PMC calculations use PMC margin; a markup selection is not allowed."
  }).refine((value) => !value.subVendorCalculation || (!value.modeCalculation && !value.inHouseCalculation && !value.pmcCalculation), {
    path: ["subVendorCalculation"], message: "Sub-Vendor calculations cannot be combined with other calculations."
  }).refine((value) => !value.subVendorCalculation || value.modeCalculationMarkupBasis === undefined, {
    path: ["modeCalculationMarkupBasis"], message: "Sub-Vendor calculations use Lisno margin; a markup selection is not allowed."
  }).refine((value) => value.modeCalculationDiscountBps === undefined || Boolean(value.modeCalculation || value.inHouseCalculation || value.pmcCalculation || value.subVendorCalculation), {
    path: ["modeCalculationDiscountBps"], message: "Mode calculation settings are required when applying a discount."
  }).refine((value) => (!value.pmcCalculation && !value.subVendorCalculation) || (value.modeCalculationDiscountBps ?? 0) <= 10_000, {
    path: ["modeCalculationDiscountBps"], message: KNOWLEDGE_CUSTOM_DISCOUNT_MESSAGE
  });

export interface AiEstimatorKnowledgeAdminRouterServices {
  readonly reference: AiEstimatorKnowledgeReferenceService;
  readonly item: AiEstimatorKnowledgeItemService;
  readonly context: AiEstimatorKnowledgeContextService;
  readonly qualityControlOptions: AiEstimatorKnowledgeQualityControlOptionService;
  readonly specificationItemNames: AiEstimatorKnowledgeSpecificationItemNameService;
  readonly materialEngineEnabled?: boolean;
  readonly materialAudit?: Pick<AuditService, "appendInMongoTransaction">;
  readonly materialWorkbook?: MaterialConfigurationWorkbookService;
  readonly materialAttachments?: ReturnType<typeof createMaterialConfigurationAttachments>;
  readonly materialVendorPricing?: MaterialVendorPricingService;
}

const masterRoutes = [
  { path: "uoms", kind: "uoms", createSchema: uomCreateSchema, updateSchema: uomUpdateSchema },
  { path: "vendors", kind: "vendors", createSchema: vendorCreateSchema, updateSchema: vendorUpdateSchema },
  { path: "taxes", kind: "taxes", createSchema: taxCreateSchema, updateSchema: taxUpdateSchema },
  { path: "priorities", kind: "priorities", createSchema: commonMasterCreateSchema, updateSchema: commonMasterUpdateSchema },
  { path: "surfaces", kind: "surfaces", createSchema: surfaceCreateSchema, updateSchema: surfaceUpdateSchema },
  { path: "modes", kind: "modes", createSchema: commonMasterCreateSchema, updateSchema: commonMasterUpdateSchema }
] as const;

function materialEngineUnavailable() {
  return new ApiError(503, "MATERIAL_ENGINE_UNAVAILABLE", "This workspace has not enabled the Material Configuration Engine.");
}

function procurementMaterialDetail(detail: Awaited<ReturnType<AiEstimatorKnowledgeAdminRouterServices["item"]["getItem"]>>, engineEnabled: boolean, canReadPrices: boolean) {
  function materialRevision(revision: typeof detail.draftRevision) {
    if (!revision) return null;
    const { id, revisionNumber, status, category, material, materialItems } = revision;
    const scoped = <T extends NonNullable<typeof material>>({ pricePaise: _price, ...item }: T) => {
      if (engineEnabled) return item.details ? { ...item, details: publicMaterialDetails(item.details, canReadPrices) } : item;
      const { specification: _spec, packQuantity: _pack, materialGroupId: _group, consumption: _rule, details: _details,
        beforeDeliveryResponsibleRoles: _before, afterDeliveryResponsibleRoles: _after, ...legacy } = item;
      return legacy;
    };
    return { id, revisionNumber, status, category, material: material ? scoped(material) : null,
      materialItems: materialItems?.map(scoped) ?? (material ? [{ ...scoped(material), id: "legacy-material" }] : []) };
  }
  const { mainLineId, mainLineName, basketId, subBasketId, status, version, activeRevision, draftRevision } = detail;
  return { mainLineId, name: mainLineName, basketId, subBasketId: subBasketId ?? null, status, version,
    activeRevision: materialRevision(activeRevision), draftRevision: materialRevision(draftRevision) };
}

export function createAiEstimatorKnowledgeAdminRouter(
  auth: AuthService,
  services: AiEstimatorKnowledgeAdminRouterServices
): Router {
  const router = Router();
  const protectedRoute = authenticate(auth);
  const prefix = "/admin/ai-estimator-knowledge";
  const procurement = "/procurement/material-configuration";
  const workbook = "/procurement/material-configuration/main-lines/:mainLineId/workbook";
  const catalogueWorkbook = "/procurement/material-configuration/workbook";
  const vendorPrices = "/procurement/material-configuration/main-lines/:mainLineId/material-items/:itemId/vendor-prices";
  const definitions = "/procurement/material-configuration/material-types/:materialTypeId/specifications";
  const requireMaterialEngine: RequestHandler = (_request, response, next) => {
    response.set("Cache-Control", "private, no-store");
    if (services.materialEngineEnabled) next();
    else next(materialEngineUnavailable());
  };
  const requireMaterialEngineForTypedFields: RequestHandler = (request, response, next) => {
    const command = request.body as z.infer<typeof knowledgeMaterialUpdateSchema>;
    const change = command.itemChange?.operation !== "remove" ? command.itemChange?.value : undefined;
    const values = [command.material, change, command.brandSelection?.newItemDetails, command.brandSelection?.editedItemDetails,
      ...Object.values(command.brandSelection?.brandItemDetails ?? {})];
    if (command.itemChange?.operation === "add" && command.itemChange.variantOfId || values.some(value => value?.specification || value?.packQuantity || value?.details ||
        value?.beforeDeliveryResponsibleRoles || value?.afterDeliveryResponsibleRoles)) {
      requireMaterialEngine(request, response, next);
    } else next();
  };
  async function scopedMaterialDetail(detail: Awaited<ReturnType<AiEstimatorKnowledgeItemService["getItem"]>>, canReadPrices: boolean) {
    const result = procurementMaterialDetail(detail, services.materialEngineEnabled === true, canReadPrices);
    if (!services.materialEngineEnabled) return { ...result, materialEngineEnabled: false };
    const revisions = [result.draftRevision, result.activeRevision].filter(revision => revision !== null);
    const sections = await AiEstimatorKnowledgeSectionModel.find({
      mainLineId: detail.mainLineId, revisionId: { $in: revisions.map(revision => revision.id) }, sectionKey: "overview"
    }).select({ revisionId: 1, "payload.uomId": 1 }).lean().exec();
    const unitsByRevision = new Map(sections.map(section => {
      const unit = (section.payload as { uomId?: unknown } | null)?.uomId;
      return [section.revisionId, typeof unit === "string" ? unit : null];
    }));
    const units = await AiEstimatorKnowledgeUomModel.find({ _id: { $in: [...unitsByRevision.values()].filter(Boolean) }, status: "active" })
      .select({ name: 1, code: 1 }).lean().exec();
    const byId = new Map(units.map(unit => [String(unit._id), unit]));
    function withUnit(revision: typeof result.draftRevision) {
      if (!revision) return null;
      const unit = byId.get(unitsByRevision.get(revision.id) ?? "");
      return { ...revision, workUomId: unit ? String(unit._id) : null, workUomLabel: unit?.code ?? null };
    }
    return {
      ...result, materialEngineEnabled: true,
      draftRevision: withUnit(result.draftRevision), activeRevision: withUnit(result.activeRevision)
    };
  }
  function workbookService() {
    if (!services.materialWorkbook) throw materialEngineUnavailable();
    return services.materialWorkbook;
  }
  const procurementLineQuerySchema = mainLineListQuerySchema.extend({
    subBasketId: stableIdSchema.optional(),
    ungrouped: includeArchivedSchema
  }).refine(query => !(query.subBasketId && query.ungrouped), "Choose either a Sub Basket or ungrouped items.");
  router.get(`${procurement}/baskets`, protectedRoute,
    requireOperation("GET /procurement/material-configuration/baskets"), validateQuery(basketListQuerySchema),
    handler(async (request, response) => {
      const { filters, pagination } = splitPagination(response.locals.validatedQuery);
      return {
        ...pageEnvelope(await services.reference.listBaskets(request.authenticatedUser!, filters, pagination), pagination),
        materialWorkbookEnabled: services.materialEngineEnabled === true && Boolean(services.materialWorkbook)
      };
    }));
  router.get(`${procurement}/baskets/:basketId/sub-baskets`, protectedRoute,
    requireOperation("GET /procurement/material-configuration/baskets/:basketId/sub-baskets"),
    validateQuery(z.object({ ...paginationFields, search: z.string().trim().min(1).max(240).optional() }).strict()),
    handler(async (request, response) => {
      const { filters, pagination } = splitPagination(response.locals.validatedQuery);
      return pageEnvelope(await services.reference.listSubBaskets(request.authenticatedUser!, String(request.params.basketId), filters, pagination), pagination);
    }));
  router.get(`${procurement}/baskets/:basketId/main-lines`, protectedRoute,
    requireOperation("GET /procurement/material-configuration/baskets/:basketId/main-lines"), validateQuery(procurementLineQuerySchema),
    handler(async (request, response) => {
      const { filters, pagination } = splitPagination(response.locals.validatedQuery);
      return pageEnvelope(await services.item.listMainLines(request.authenticatedUser!, String(request.params.basketId), filters, pagination, true), pagination);
    }));
  router.get(`${procurement}/main-lines/:mainLineId`, protectedRoute,
    requireOperation("GET /procurement/material-configuration/main-lines/:mainLineId"),
    handler(async (request, response) => {
      response.set("Cache-Control", "private, no-store");
      return scopedMaterialDetail(await services.item.getItem(request.authenticatedUser!, String(request.params.mainLineId), true),
        hasPermission(request.authenticatedUser!.role, "procurement.material_configuration.vendor_prices.manage"));
    }));
  router.get(`${procurement}/master-options`, protectedRoute,
    requireOperation("GET /procurement/material-configuration/master-options"), requireMaterialEngine, validateQuery(materialMasterOptionSearchSchema),
    handler(async (request, response) => {
      response.set("Cache-Control", "private, no-store");
      return services.item.searchMaterialMasterOptions(request.authenticatedUser!, response.locals.validatedQuery);
    }));
  router.post(`${procurement}/master-options`, protectedRoute,
    requireOperation("POST /procurement/material-configuration/master-options"), requireMaterialEngine, validateBody(materialMasterOptionCreateSchema),
    handler(async request => services.item.createMaterialMasterOption(request.authenticatedUser!, request.body), 201));
  router.patch(`${procurement}/master-options/:optionId`, protectedRoute,
    requireOperation("PATCH /procurement/material-configuration/master-options/:optionId"), requireMaterialEngine, validateBody(materialMasterOptionUpdateSchema),
    handler(async request => services.item.updateMaterialMasterOption(request.authenticatedUser!, String(request.params.optionId), request.body)));
  router.get(`${procurement}/material-options`, protectedRoute,
    requireOperation("GET /procurement/material-configuration/material-options"), validateQuery(knowledgeMaterialOptionListSchema),
    handler(async (request, response) => {
      response.set("Cache-Control", "private, no-store");
      const { kind, mainLineId } = response.locals.validatedQuery;
      return services.item.listMaterialOptions(request.authenticatedUser!, kind, mainLineId, true);
    }));
  function requireScopedMaterialMaster(kind: string) {
    if (services.materialEngineEnabled && (kind === "material_type" || kind === "material_category")) {
      throw new ApiError(422, "MATERIAL_MASTER_REQUIRED", "Use Material Configuration to create categories and assign types to a category.");
    }
  }

  router.post(`${procurement}/material-options`, protectedRoute,
    requireOperation("POST /procurement/material-configuration/material-options"), validateBody(knowledgeMaterialOptionCreateSchema),
    handler(async request => {
      requireScopedMaterialMaster(request.body.kind);
      return services.item.createMaterialOption(request.authenticatedUser!, request.body, true);
    }, 201));
  router.put(`${procurement}/main-lines/:mainLineId/revisions/:revisionId/material-configuration`, protectedRoute,
    requireOperation("PUT /procurement/material-configuration/main-lines/:mainLineId/revisions/:revisionId/material-configuration"),
    validateBody(knowledgeMaterialUpdateSchema), requireMaterialEngineForTypedFields,
    handler(async request => scopedMaterialDetail(await services.item.updateMaterialConfiguration(
      request.authenticatedUser!, String(request.params.mainLineId), String(request.params.revisionId), request.body, true, services.materialEngineEnabled === true
    ), hasPermission(request.authenticatedUser!.role, "procurement.material_configuration.vendor_prices.manage"))));

  router.put(`${procurement}/main-lines/:mainLineId/revisions/:revisionId/material-items/:itemId/consumption`, protectedRoute,
    requireOperation("PUT /procurement/material-configuration/main-lines/:mainLineId/revisions/:revisionId/material-items/:itemId/consumption"),
    requireMaterialEngine, validateBody(knowledgeMaterialConsumptionUpdateSchema),
    handler(async request => scopedMaterialDetail(await services.item.saveMaterialConsumption(
      request.authenticatedUser!, String(request.params.mainLineId), String(request.params.revisionId),
      String(request.params.itemId), request.body
    ), hasPermission(request.authenticatedUser!.role, "procurement.material_configuration.vendor_prices.manage"))));

  router.patch(`${procurement}/material-types/:materialTypeId`, protectedRoute,
    requireOperation("PATCH /procurement/material-configuration/material-types/:materialTypeId"),
    requireMaterialEngine, validateBody(knowledgeMaterialTypeLabelUpdateSchema),
    handler(async request => services.item.updateMaterialTypeLabel(
      request.authenticatedUser!, String(request.params.materialTypeId), request.body
    )));
  router.get(vendorPrices, protectedRoute,
    requireOperation("GET /procurement/material-configuration/main-lines/:mainLineId/material-items/:itemId/vendor-prices"),
    requireMaterialEngine, handler(async request => {
      if (!services.materialVendorPricing) throw materialEngineUnavailable();
      return services.materialVendorPricing.list(request.authenticatedUser!, String(request.params.mainLineId), String(request.params.itemId));
    }));
  router.put(vendorPrices, protectedRoute,
    requireOperation("PUT /procurement/material-configuration/main-lines/:mainLineId/material-items/:itemId/vendor-prices"),
    requireMaterialEngine, validateBody(materialVendorPriceUpsertSchema),
    handler(async request => {
      if (!services.materialVendorPricing) throw materialEngineUnavailable();
      return services.materialVendorPricing.upsert(request.authenticatedUser!, String(request.params.mainLineId), String(request.params.itemId), request.body);
    }));
  router.get(`${procurement}/material-names`, protectedRoute, requireOperation("GET /procurement/material-configuration/material-names"),
    requireMaterialEngine, validateQuery(materialNameListSchema),
    handler(async (request, response) => services.item.listMaterialNames(request.authenticatedUser!, response.locals.validatedQuery)));
  router.post(`${procurement}/material-names`, protectedRoute, requireOperation("POST /procurement/material-configuration/material-names"),
    requireMaterialEngine, validateBody(materialNameCreateSchema),
    handler(async request => services.item.createMaterialName(request.authenticatedUser!, request.body), 201));
  router.get(`${procurement}/units`, protectedRoute, requireOperation("GET /procurement/material-configuration/units"),
    requireMaterialEngine, handler(async request => services.item.listMaterialUnits(request.authenticatedUser!)));

  router.post(`${procurement}/units`, protectedRoute,
    requireOperation("POST /procurement/material-configuration/units"), requireMaterialEngine, validateBody(uomCreateSchema),
    handler(async request => services.reference.createMaster(request.authenticatedUser!, "uoms", request.body, true), 201));
  router.patch(`${procurement}/units/:id`, protectedRoute,
    requireOperation("PATCH /procurement/material-configuration/units/:id"), requireMaterialEngine, validateBody(uomUpdateSchema),
    handler(async request => services.reference.updateMaster(request.authenticatedUser!, "uoms", String(request.params.id), request.body, true)));

  const specificationDatasheets = `${prefix}/main-lines/:mainLineId/specification-datasheets`;
  router.get(`${specificationDatasheets}/:attachmentId`, protectedRoute,
    requireOperation("GET /admin/ai-estimator-knowledge/main-lines/:mainLineId/specification-datasheets/:attachmentId"),
    async (request, response) => {
      if (!services.materialAttachments) throw materialEngineUnavailable();
      const file = await services.materialAttachments.read(request.authenticatedUser!, String(request.params.mainLineId), String(request.params.attachmentId), true);
      response.set("Cache-Control", "private, no-store").set("X-Content-Type-Options", "nosniff")
        .attachment(file.filename).type(file.mimeType).send(file.bytes);
    });

  const materialAttachments = `${procurement}/main-lines/:mainLineId/attachments`;
  router.post(materialAttachments, protectedRoute,
    requireOperation("POST /procurement/material-configuration/main-lines/:mainLineId/attachments"), requireMaterialEngine,
    handler(async request => {
      if (!services.materialAttachments) throw materialEngineUnavailable();
      return services.materialAttachments.upload(request, request.authenticatedUser!, String(request.params.mainLineId));
    }, 201));
  router.get(`${materialAttachments}/:attachmentId`, protectedRoute,
    requireOperation("GET /procurement/material-configuration/main-lines/:mainLineId/attachments/:attachmentId"), requireMaterialEngine,
    async (request, response) => {
      if (!services.materialAttachments) throw materialEngineUnavailable();
      const file = await services.materialAttachments.read(request.authenticatedUser!, String(request.params.mainLineId), String(request.params.attachmentId));
      response.set("X-Content-Type-Options", "nosniff").attachment(file.filename).type(file.mimeType).send(file.bytes);
    });

  router.get(`${procurement}/specification-masters`, protectedRoute,
    requireOperation("GET /procurement/material-configuration/specification-masters"), requireMaterialEngine, validateQuery(materialSpecificationMasterQuery),
    handler(async (request, response) => {
      response.set("Cache-Control", "private, no-store");
      return listMaterialSpecificationMasters(request.authenticatedUser!, response.locals.validatedQuery);
    }));
  router.post(`${procurement}/specification-masters`, protectedRoute,
    requireOperation("POST /procurement/material-configuration/specification-masters"), requireMaterialEngine, validateBody(materialSpecificationMasterCommand),
    handler(async request => {
      if (!services.materialAudit) throw materialEngineUnavailable();
      return writeMaterialSpecificationMaster(request.authenticatedUser!, request.body, services.materialAudit);
    }));
  router.put(`${procurement}/material-types/:materialTypeId/specification-mapping`, protectedRoute,
    requireOperation("PUT /procurement/material-configuration/material-types/:materialTypeId/specification-mapping"),
    requireMaterialEngine, validateBody(materialSpecificationCommandSchema),
    handler(async request => {
      if (request.body.action !== "save_mapping") throw new ApiError(400, "VALIDATION_ERROR", "Submit a specification mapping draft.");
      return services.item.updateMaterialSpecifications(request.authenticatedUser!, String(request.params.materialTypeId), request.body);
    }));

  router.get(definitions, protectedRoute,
    requireOperation("GET /procurement/material-configuration/material-types/:materialTypeId/specifications"),
    requireMaterialEngine,
    handler(async request => services.item.listMaterialSpecifications(request.authenticatedUser!, String(request.params.materialTypeId))));
  router.post(definitions, protectedRoute,
    requireOperation("POST /procurement/material-configuration/material-types/:materialTypeId/specifications"),
    requireMaterialEngine, validateBody(materialSpecificationCommandSchema),
    handler(async request => services.item.updateMaterialSpecifications(request.authenticatedUser!, String(request.params.materialTypeId), request.body)));

  router.get(`${catalogueWorkbook}/reference.pdf`, protectedRoute,
    requireOperation("GET /procurement/material-configuration/workbook/reference.pdf"), requireMaterialEngine,
    async (_request, response) => {
      const pdf = await materialWorkbookReferencePdf();
      response.set("Cache-Control", "private, no-store").set("X-Content-Type-Options", "nosniff")
        .attachment("Lisno-material-workbook-guide.pdf").type("application/pdf").send(pdf);
    });
  router.get(catalogueWorkbook, protectedRoute, requireOperation("GET /procurement/material-configuration/workbook"),
    requireMaterialEngine,
    handler(async request => workbookService().exportCatalogue(request.authenticatedUser!)));
  router.post(`${catalogueWorkbook}/preview`, protectedRoute, requireOperation("POST /procurement/material-configuration/workbook/preview"),
    requireMaterialEngine, validateBody(materialCatalogueCommandSchema),
    handler(async request => workbookService().previewCatalogue(request.authenticatedUser!, request.body)));
  router.post(`${catalogueWorkbook}/apply`, protectedRoute, requireOperation("POST /procurement/material-configuration/workbook/apply"),
    requireMaterialEngine, validateBody(materialCatalogueApplySchema),
    handler(async request => workbookService().applyCatalogue(request.authenticatedUser!, request.body)));

  router.get(workbook, protectedRoute, requireOperation("GET /procurement/material-configuration/main-lines/:mainLineId/workbook"),
    requireMaterialEngine,
    handler(async request => workbookService().export(request.authenticatedUser!, String(request.params.mainLineId))));
  router.post(`${workbook}/preview`, protectedRoute, requireOperation("POST /procurement/material-configuration/main-lines/:mainLineId/workbook/preview"),
    requireMaterialEngine, validateBody(materialWorkbookCommandSchema),
    handler(async request => workbookService().preview(request.authenticatedUser!, String(request.params.mainLineId), request.body)));
  router.post(`${workbook}/apply`, protectedRoute, requireOperation("POST /procurement/material-configuration/main-lines/:mainLineId/workbook/apply"),
    requireMaterialEngine, validateBody(materialWorkbookApplySchema),
    handler(async request => workbookService().apply(request.authenticatedUser!, String(request.params.mainLineId), request.body)));
  router.get(`${workbook}/history`, protectedRoute, requireOperation("GET /procurement/material-configuration/main-lines/:mainLineId/workbook/history"),
    requireMaterialEngine,
    handler(async request => workbookService().history(request.authenticatedUser!, String(request.params.mainLineId))));

  router.get(`${prefix}/material-options`, protectedRoute,
    requireOperation("GET /admin/ai-estimator-knowledge/material-options"), validateQuery(knowledgeMaterialOptionListSchema),
    handler(async (request, response) => {
      response.set("Cache-Control", "private, no-store");
      const { kind, mainLineId } = response.locals.validatedQuery;
      return services.item.listMaterialOptions(request.authenticatedUser!, kind, mainLineId);
    }));
  router.post(`${prefix}/material-options`, protectedRoute,
    requireOperation("POST /admin/ai-estimator-knowledge/material-options"), validateBody(knowledgeMaterialOptionCreateSchema),
    handler(async request => {
      requireScopedMaterialMaster(request.body.kind);
      return services.item.createMaterialOption(request.authenticatedUser!, request.body);
    }, 201));
  router.put(`${prefix}/main-lines/:mainLineId/revisions/:revisionId/material-configuration`, protectedRoute,
    requireOperation("PUT /admin/ai-estimator-knowledge/main-lines/:mainLineId/revisions/:revisionId/material-configuration"),
    validateBody(knowledgeMaterialUpdateSchema), requireMaterialEngineForTypedFields,
    handler(async request => services.item.updateMaterialConfiguration(request.authenticatedUser!, String(request.params.mainLineId), String(request.params.revisionId), request.body, false, services.materialEngineEnabled === true)));

  router.patch(`${prefix}/vendors/:id/classification`, protectedRoute,
    requireOperation("PATCH /admin/ai-estimator-knowledge/vendors/:id/classification"),
    validateBody(procurementVendorClassificationCommandSchema),
    handler(async (request, response) => {
      response.set("Cache-Control", "private, no-store");
      return services.reference.updateVendorClassification(request.authenticatedUser!, String(request.params.id), request.body);
    }));

  router.get(`${prefix}/vendors/:id`, protectedRoute,
    requireOperation("GET /admin/ai-estimator-knowledge/vendors/:id"),
    handler(async (request, response) => {
      response.set("Cache-Control", "private, no-store");
      return services.reference.getVendorDetail(request.authenticatedUser!, String(request.params.id));
    }));

  router.get(
    `${prefix}/specification-item-names`,
    protectedRoute,
    requireOperation("GET /admin/ai-estimator-knowledge/specification-item-names"),
    validateQuery(specificationItemNameListQuerySchema),
    handler(async (request, response) => {
      response.set("Cache-Control", "private, no-store");
      return services.specificationItemNames.list(request.authenticatedUser!, response.locals.validatedQuery);
    })
  );
  router.get(
    `${prefix}/quality-control-options`,
    protectedRoute,
    requireOperation("GET /admin/ai-estimator-knowledge/quality-control-options"),
    validateQuery(qualityControlOptionListQuerySchema),
    handler(async (request, response) => services.qualityControlOptions.list(
      request.authenticatedUser!,
      response.locals.validatedQuery.kind
    ))
  );
  router.post(
    `${prefix}/quality-control-options`,
    protectedRoute,
    requireOperation("POST /admin/ai-estimator-knowledge/quality-control-options"),
    validateBody(qualityControlOptionCreateSchema),
    handler(async (request) => services.qualityControlOptions.create(
      request.authenticatedUser!,
      request.body
    ), 201)
  );

  router.get(
    `${prefix}/baskets`,
    protectedRoute,
    requireOperation("GET /admin/ai-estimator-knowledge/baskets"),
    validateQuery(basketListQuerySchema),
    handler(async (request, response) => {
      const { filters, pagination } = splitPagination(response.locals.validatedQuery);
      return pageEnvelope(await services.reference.listBaskets(request.authenticatedUser!, filters, pagination), pagination);
    })
  );
  router.post(
    `${prefix}/baskets`,
    protectedRoute,
    requireOperation("POST /admin/ai-estimator-knowledge/baskets"),
    validateBody(basketCreateSchema),
    handler(async (request) => services.reference.createBasket(request.authenticatedUser!, request.body), 201)
  );
  router.patch(
    `${prefix}/baskets/:basketId`,
    protectedRoute,
    requireOperation("PATCH /admin/ai-estimator-knowledge/baskets/:basketId"),
    validateBody(basketUpdateSchema),
    handler(async (request) => services.reference.updateBasket(request.authenticatedUser!, String(request.params.basketId), request.body))
  );
  router.get(
    `${prefix}/baskets/:basketId/quality`,
    protectedRoute,
    requireOperation("GET /admin/ai-estimator-knowledge/baskets/:basketId/quality"),
    handler(async (request) => services.reference.getBasketQuality(request.authenticatedUser!, String(request.params.basketId)))
  );
  router.put(
    `${prefix}/baskets/:basketId/quality`,
    protectedRoute,
    requireOperation("PUT /admin/ai-estimator-knowledge/baskets/:basketId/quality"),
    validateBody(basketQualityUpdateSchema),
    handler(async (request) => services.reference.updateBasketQuality(request.authenticatedUser!, String(request.params.basketId), request.body))
  );
  router.delete(
    `${prefix}/baskets/:basketId`,
    protectedRoute,
    requireOperation("DELETE /admin/ai-estimator-knowledge/baskets/:basketId"),
    validateBody(permanentDeleteBasketSchema),
    handler(async (request) => services.reference.permanentlyDeleteBasket(
      request.authenticatedUser!,
      String(request.params.basketId),
      request.body
    ))
  );
  router.get(
    `${prefix}/baskets/:basketId/deletion-impact`,
    protectedRoute,
    requireOperation("GET /admin/ai-estimator-knowledge/baskets/:basketId/deletion-impact"),
    handler(async (request) => services.reference.getBasketDeletionImpact(
      request.authenticatedUser!,
      String(request.params.basketId)
    ))
  );
  router.get(
    `${prefix}/baskets/:basketId/sub-baskets`,
    protectedRoute,
    requireOperation("GET /admin/ai-estimator-knowledge/baskets/:basketId/sub-baskets"),
    validateQuery(z.object({ ...paginationFields, search: z.string().trim().min(1).max(240).optional() }).strict()),
    handler(async (request, response) => {
      const { filters, pagination } = splitPagination(response.locals.validatedQuery);
      return pageEnvelope(await services.reference.listSubBaskets(request.authenticatedUser!, String(request.params.basketId), filters, pagination), pagination);
    })
  );
  router.post(
    `${prefix}/baskets/:basketId/sub-baskets`,
    protectedRoute,
    requireOperation("POST /admin/ai-estimator-knowledge/baskets/:basketId/sub-baskets"),
    validateBody(z.object({ name: shortTextSchema }).strict()),
    handler(async (request) => services.reference.createSubBasket(request.authenticatedUser!, String(request.params.basketId), request.body), 201)
  );
  router.patch(
    `${prefix}/baskets/:basketId/sub-baskets/:subBasketId`,
    protectedRoute,
    requireOperation("PATCH /admin/ai-estimator-knowledge/baskets/:basketId/sub-baskets/:subBasketId"),
    validateBody(subBasketUpdateSchema),
    handler(async (request) => services.reference.updateSubBasket(
      request.authenticatedUser!,
      String(request.params.basketId),
      String(request.params.subBasketId),
      request.body
    ))
  );
  router.get(
    `${prefix}/baskets/:basketId/sub-baskets/:subBasketId/margins`,
    protectedRoute,
    requireOperation("GET /admin/ai-estimator-knowledge/baskets/:basketId/sub-baskets/:subBasketId/margins"),
    validateQuery(modeTierQuerySchema.extend({ inHouseScope: inHouseScopeSchema })),
    handler(async (request, response) => services.item.getSubBasketMargins(
      request.authenticatedUser!, String(request.params.basketId), String(request.params.subBasketId),
      response.locals.validatedQuery.modeTier, response.locals.validatedQuery.inHouseScope
    ))
  );
  router.post(
    `${prefix}/baskets/:basketId/sub-baskets/:subBasketId/margins/preview`,
    protectedRoute,
    requireOperation("POST /admin/ai-estimator-knowledge/baskets/:basketId/sub-baskets/:subBasketId/margins/preview"),
    validateBody(marginPreviewSchema),
    handler(async request => services.item.previewMarginDecision(
      request.authenticatedUser!, String(request.params.basketId), String(request.params.subBasketId), request.body
    ))
  );
  router.get(
    `${prefix}/baskets/:basketId/sub-baskets/:subBasketId/margins/matrix`,
    protectedRoute,
    requireOperation("GET /admin/ai-estimator-knowledge/baskets/:basketId/sub-baskets/:subBasketId/margins/matrix"),
    validateQuery(z.object({ inHouseScope: inHouseScopeSchema }).strict()),
    handler(async (request, response) => services.item.getMarginMatrix(
      request.authenticatedUser!, String(request.params.basketId), String(request.params.subBasketId), response.locals.validatedQuery.inHouseScope
    ))
  );
  router.post(
    `${prefix}/baskets/:basketId/sub-baskets/:subBasketId/margins/defaults`,
    protectedRoute,
    requireOperation("POST /admin/ai-estimator-knowledge/baskets/:basketId/sub-baskets/:subBasketId/margins/defaults"),
    validateBody(marginDefaultsSchema),
    handler(async request => services.item.commitMarginDecision(
      request.authenticatedUser!, String(request.params.basketId), String(request.params.subBasketId), request.body
    ))
  );
  router.post(
    `${prefix}/baskets/:basketId/sub-baskets/:subBasketId/margins/approve`,
    protectedRoute,
    requireOperation("POST /admin/ai-estimator-knowledge/baskets/:basketId/sub-baskets/:subBasketId/margins/approve"),
    validateBody(marginApprovalSchema),
    handler(async request => services.item.commitMarginDecision(
      request.authenticatedUser!, String(request.params.basketId), String(request.params.subBasketId), request.body
    ))
  );
  router.post(
    `${prefix}/baskets/:basketId/sub-baskets/:subBasketId/margins/apply`,
    protectedRoute,
    requireOperation("POST /admin/ai-estimator-knowledge/baskets/:basketId/sub-baskets/:subBasketId/margins/apply"),
    validateBody(z.object({ mode: z.enum(["pmc", "sub_vendor", "in_house"]), versionToken: z.string().regex(/^[a-f0-9]{64}$/u), targetMainLineId: stableIdSchema.optional() }).strict()),
    handler(async (request) => services.item.applySubBasketMargins(
      request.authenticatedUser!, String(request.params.basketId), String(request.params.subBasketId), request.body
    ))
  );
  router.get(
    `${prefix}/baskets/:basketId/sub-baskets/:subBasketId/deletion-impact`,
    protectedRoute,
    requireOperation("GET /admin/ai-estimator-knowledge/baskets/:basketId/sub-baskets/:subBasketId/deletion-impact"),
    handler(async (request) => services.reference.getSubBasketDeletionImpact(
      request.authenticatedUser!, String(request.params.basketId), String(request.params.subBasketId)
    ))
  );
  router.delete(
    `${prefix}/baskets/:basketId/sub-baskets/:subBasketId`,
    protectedRoute,
    requireOperation("DELETE /admin/ai-estimator-knowledge/baskets/:basketId/sub-baskets/:subBasketId"),
    validateBody(subBasketDeleteSchema),
    handler(async (request) => services.reference.permanentlyDeleteSubBasket(
      request.authenticatedUser!, String(request.params.basketId), String(request.params.subBasketId), request.body
    ))
  );
  router.get(
    `${prefix}/baskets/:basketId/main-lines`,
    protectedRoute,
    requireOperation("GET /admin/ai-estimator-knowledge/baskets/:basketId/main-lines"),
    validateQuery(mainLineListQuerySchema),
    handler(async (request, response) => {
      const { filters, pagination } = splitPagination(response.locals.validatedQuery);
      return pageEnvelope(await services.item.listMainLines(request.authenticatedUser!, String(request.params.basketId), filters, pagination), pagination);
    })
  );
  router.post(
    `${prefix}/baskets/:basketId/main-lines`,
    protectedRoute,
    requireOperation("POST /admin/ai-estimator-knowledge/baskets/:basketId/main-lines"),
    validateBody(mainLineCreateSchema),
    handler(async (request) => services.item.createMainLine(request.authenticatedUser!, String(request.params.basketId), request.body), 201)
  );
  router.patch(
    `${prefix}/main-lines/:mainLineId`,
    protectedRoute,
    requireOperation("PATCH /admin/ai-estimator-knowledge/main-lines/:mainLineId"),
    validateBody(mainLineUpdateSchema),
    handler(async (request) => services.item.updateMainLine(request.authenticatedUser!, String(request.params.mainLineId), request.body))
  );
  router.delete(
    `${prefix}/main-lines/:mainLineId`,
    protectedRoute,
    requireOperation("DELETE /admin/ai-estimator-knowledge/main-lines/:mainLineId"),
    validateBody(mainLineDeleteSchema),
    handler(async (request) => services.item.permanentlyDeleteMainLine(request.authenticatedUser!, String(request.params.mainLineId), request.body))
  );
  router.get(
    `${prefix}/items`,
    protectedRoute,
    requireOperation("GET /admin/ai-estimator-knowledge/items"),
    validateQuery(itemListQuerySchema),
    handler(async (request, response) => {
      const { filters, pagination } = splitPagination(response.locals.validatedQuery);
      return pageEnvelope(await services.item.listItems(request.authenticatedUser!, filters, pagination), pagination);
    })
  );
  router.get(
    `${prefix}/main-lines/:mainLineId`,
    protectedRoute,
    requireOperation("GET /admin/ai-estimator-knowledge/main-lines/:mainLineId"),
    handler(async (request) => services.item.getItem(request.authenticatedUser!, String(request.params.mainLineId)))
  );
  router.get(
    `${prefix}/main-lines/:mainLineId/history`,
    protectedRoute,
    requireOperation("GET /admin/ai-estimator-knowledge/main-lines/:mainLineId/history"),
    validateQuery(z.object(paginationFields).strict()),
    handler(async (request, response) => {
      const { pagination } = splitPagination(response.locals.validatedQuery);
      return pageEnvelope(await services.item.history(request.authenticatedUser!, String(request.params.mainLineId), pagination), pagination);
    })
  );
  router.post(
    `${prefix}/main-lines/:mainLineId/revisions`,
    protectedRoute,
    requireOperation("POST /admin/ai-estimator-knowledge/main-lines/:mainLineId/revisions"),
    validateBody(revisionCreateSchema),
    handler(async (request) => services.item.createRevision(request.authenticatedUser!, String(request.params.mainLineId), request.body), 201)
  );
  router.get(
    `${prefix}/main-lines/:mainLineId/revisions/:revisionId/sections/:sectionKey`,
    protectedRoute,
    requireOperation("GET /admin/ai-estimator-knowledge/main-lines/:mainLineId/revisions/:revisionId/sections/:sectionKey"),
    validateSectionKey,
    handler(async (request) => services.item.getSection(request.authenticatedUser!, String(request.params.mainLineId), String(request.params.revisionId), request.params.sectionKey as KnowledgeSectionKey, parseModeTierQuery(request.query)))
  );
  router.put(
    `${prefix}/main-lines/:mainLineId/revisions/:revisionId/sections/:sectionKey`,
    protectedRoute,
    requireOperation("PUT /admin/ai-estimator-knowledge/main-lines/:mainLineId/revisions/:revisionId/sections/:sectionKey"),
    validateSectionKey,
    validateBody(sectionUpdateSchema),
    validateSectionPayload,
    handler(async (request) => services.item.updateSection(request.authenticatedUser!, String(request.params.mainLineId), String(request.params.revisionId), request.params.sectionKey as KnowledgeSectionKey, request.body))
  );
  router.post(
    `${prefix}/main-lines/:mainLineId/revisions/:revisionId/initialize-tier-descriptions`,
    protectedRoute,
    requireOperation("POST /admin/ai-estimator-knowledge/main-lines/:mainLineId/revisions/:revisionId/initialize-tier-descriptions"),
    validateBody(tierDescriptionInitializationSchema),
    handler(async (request) => services.item.initializeTierDescriptions(request.authenticatedUser!, String(request.params.mainLineId), String(request.params.revisionId), request.body))
  );
  router.post(
    `${prefix}/main-lines/:mainLineId/revisions/:revisionId/activate`,
    protectedRoute,
    requireOperation("POST /admin/ai-estimator-knowledge/main-lines/:mainLineId/revisions/:revisionId/activate"),
    validateBody(activationSchema),
    handler(async (request) => services.item.activate(request.authenticatedUser!, String(request.params.mainLineId), String(request.params.revisionId), request.body))
  );
  router.post(
    `${prefix}/main-lines/:mainLineId/deactivate`,
    protectedRoute,
    requireOperation("POST /admin/ai-estimator-knowledge/main-lines/:mainLineId/deactivate"),
    validateBody(expectedVersionCommandSchema),
    handler(async (request) => services.item.deactivate(request.authenticatedUser!, String(request.params.mainLineId), request.body))
  );
  router.post(
    `${prefix}/main-lines/:mainLineId/duplicate`,
    protectedRoute,
    requireOperation("POST /admin/ai-estimator-knowledge/main-lines/:mainLineId/duplicate"),
    validateBody(duplicateSchema),
    handler(async (request) => services.item.duplicate(request.authenticatedUser!, String(request.params.mainLineId), request.body), 201)
  );
  router.post(
    `${prefix}/preview`,
    protectedRoute,
    requireOperation("POST /admin/ai-estimator-knowledge/preview"),
    validateBody(aiEstimatorKnowledgePreviewSchema),
    handler(async (request) => services.context.preview(request.authenticatedUser!, request.body as CalculateKnowledgePreviewInput))
  );

  for (const master of masterRoutes) registerMasterRoutes(router, protectedRoute, services.reference, master);

  return router;
}

function registerMasterRoutes(
  router: Router,
  protectedRoute: RequestHandler,
  service: AiEstimatorKnowledgeReferenceService,
  master: (typeof masterRoutes)[number]
): void {
  const basePath = `/admin/ai-estimator-knowledge/${master.path}` as const;
  const listOperation = `GET ${basePath}` as const;
  const createOperation = `POST ${basePath}` as const;
  const updateOperation = `PATCH ${basePath}/:id` as const;
  const archiveOperation = `DELETE ${basePath}/:id` as const;
  const listSchema = z.object({
    ...paginationFields,
    search: z.string().trim().min(1).max(240).optional(),
    status: z.enum(AI_ESTIMATOR_KNOWLEDGE_MASTER_STATUSES).optional(),
    includeArchived: includeArchivedSchema,
    ...(master.kind === "vendors" ? { vendorType: z.enum(["execution", "supplier"]).optional(), mainBasketId: stableIdSchema.optional(), subBasketId: stableIdSchema.optional(),
      effectiveStatus: z.enum(["active", "under_review", "inactive", "archived"]).optional(), includeDirectoryOverview: includeArchivedSchema } : {})
  }).strict();

  router.get(basePath, protectedRoute, requireOperation(listOperation), validateQuery(listSchema),
    handler(async (request, response) => {
      const { filters, pagination } = splitPagination(response.locals.validatedQuery);
      const page = await service.listMasters(request.authenticatedUser!, master.kind as AiEstimatorKnowledgeMasterType, filters, pagination);
      return { ...pageEnvelope(page, pagination), ...(master.kind === "vendors" && filters.includeDirectoryOverview === true && page.directoryOverview ? { directoryOverview: page.directoryOverview } : {}) };
    }));
  router.post(basePath, protectedRoute, requireOperation(createOperation), validateBody(master.createSchema),
    handler(async (request) => service.createMaster(request.authenticatedUser!, master.kind, request.body), 201));
  router.patch(`${basePath}/:id`, protectedRoute, requireOperation(updateOperation), validateBody(master.updateSchema),
    handler(async (request) => service.updateMaster(request.authenticatedUser!, master.kind, String(request.params.id), request.body)));
  router.delete(`${basePath}/:id`, protectedRoute, requireOperation(archiveOperation), validateBody(archiveSchema),
    handler(async (request) => service.archiveMaster(request.authenticatedUser!, master.kind, String(request.params.id), request.body)));
}

function splitPagination(input: Record<string, unknown>): {
  filters: Record<string, unknown>;
  pagination: { limit: number; offset: number };
} {
  const { limit, offset, ...filters } = input;
  return {
    filters,
    pagination: { limit: Number(limit), offset: Number(offset) }
  };
}

function pageEnvelope<T>(
  page: { items: T[]; total: number },
  pagination: { limit: number; offset: number }
) {
  return {
    items: page.items,
    pagination: {
      ...pagination,
      total: page.total,
      hasMore: pagination.offset + page.items.length < page.total
    }
  };
}

function handler(
  operation: (request: Parameters<RequestHandler>[0], response: Parameters<RequestHandler>[1]) => Promise<unknown>,
  successStatus = 200
): RequestHandler {
  return async (request, response, next) => {
    try {
      response.status(successStatus).json({ data: await operation(request, response) });
    } catch (error) {
      next(error);
    }
  };
}

const validateSectionKey: RequestHandler = (request, _response, next) => {
  const parsed = z.enum(AI_ESTIMATOR_KNOWLEDGE_SECTION_KEYS).safeParse(request.params.sectionKey);
  if (!parsed.success) {
    next(new ApiError(400, "VALIDATION_ERROR", "Request validation failed.", {
      sectionKey: "Knowledge section is invalid."
    }));
    return;
  }
  request.params.sectionKey = parsed.data;
  next();
};

const validateSectionPayload: RequestHandler = (request, _response, next) => {
  const sectionKey = request.params.sectionKey as KnowledgeSectionKey;
  if (request.body.marginEdits?.length && (sectionKey !== "advanced" || request.body.modeTier === "default")) {
    next(new ApiError(400, "VALIDATION_ERROR", "Request validation failed.", {
      marginEdits: "Margin fields belong to a Signature, Premium or Functional Mode section."
    }));
    return;
  }
  const issues = validateKnowledgeSectionPayload(sectionKey, request.body.payload);
  if (issues.length > 0) {
    next(new ApiError(400, "VALIDATION_ERROR", "Request validation failed.", Object.fromEntries(
      issues.map((issue) => [issue.path, issue.message])
    )));
    return;
  }
  next();
};
