import { ROOM_CATEGORIES } from "../domain/estimate-room-options.js";
import { KNOWLEDGE_MODE_TIERS, KNOWLEDGE_MODE_CONFIGURATION_SCOPES } from "../domain/ai-estimator-knowledge-mode-tiers.js";
import { DESIGN_RULE_KEYS } from "../domain/main-line-design-rules.js";
import {
} from "../contracts/ai-estimator-knowledge.js";
import {
  AI_ESTIMATOR_KNOWLEDGE_AVAILABILITY_STATES,
  AI_ESTIMATOR_KNOWLEDGE_COMPLETENESS_STATES,
  AI_ESTIMATOR_KNOWLEDGE_DURATION_UNITS,
  AI_ESTIMATOR_KNOWLEDGE_EXECUTION_SOURCES,
  AI_ESTIMATOR_KNOWLEDGE_ITEM_STATUSES,
  AI_ESTIMATOR_KNOWLEDGE_MASTER_STATUSES,
  AI_ESTIMATOR_KNOWLEDGE_MAX_ARRAY_ITEMS,
  AI_ESTIMATOR_KNOWLEDGE_MAX_MODE_FIELDS,
  AI_ESTIMATOR_KNOWLEDGE_MAX_MODE_FIELD_OPTIONS,
  AI_ESTIMATOR_KNOWLEDGE_MAX_SPECIFICATION_FIELDS,
  AI_ESTIMATOR_KNOWLEDGE_MAX_SPECIFICATION_FIELD_OPTIONS,
  AI_ESTIMATOR_KNOWLEDGE_MODE_KINDS,
  AI_ESTIMATOR_KNOWLEDGE_QUANTITY_GAP_BEHAVIORS,
  AI_ESTIMATOR_KNOWLEDGE_QUALITY_PARAMETER_TYPES,
  AI_ESTIMATOR_KNOWLEDGE_REVISION_STATUSES,
  AI_ESTIMATOR_KNOWLEDGE_SECTION_APPLICABILITY,
  AI_ESTIMATOR_KNOWLEDGE_SECTION_KEYS,
  AI_ESTIMATOR_KNOWLEDGE_SPECIFICATION_FIELD_TYPES,
  AI_ESTIMATOR_KNOWLEDGE_TAX_TREATMENTS,
  AI_ESTIMATOR_KNOWLEDGE_VERSION_STATUSES
} from "../domain/ai-estimator-knowledge.js";
import { AI_ESTIMATOR_KNOWLEDGE_PRIORITY_SEMANTIC_TIERS } from "../domain/ai-estimator-knowledge-priority.js";
import {
  AI_ESTIMATOR_KNOWLEDGE_QUALITY_CONTROL_OPTION_KINDS,
  AI_ESTIMATOR_KNOWLEDGE_QUALITY_CONTROL_OPTION_NAME_MAX_LENGTH
} from "../domain/ai-estimator-knowledge-quality-control-option.js";

type OpenApiObject = Readonly<Record<string, unknown>>;

const ref = (name: string) => ({ $ref: `#/components/schemas/${name}` }) as const;
const jsonRequest = (name: string) => ({
  required: true,
  content: { "application/json": { schema: ref(name) } },
  "x-lisno-schema-completeness": "exact"
}) as const;

const procurementMaterial = "/procurement/material-configuration";
const admin = "/admin/ai-estimator-knowledge";
const masterFamilies = ["uoms", "vendors", "taxes", "priorities", "surfaces", "modes"] as const;

export const AI_ESTIMATOR_KNOWLEDGE_REQUEST_BODIES: Readonly<Record<string, OpenApiObject>> = {
  [`POST ${procurementMaterial}/master-options`]: jsonRequest("MaterialMasterOptionCreate"),
  [`PATCH ${procurementMaterial}/master-options/:optionId`]: jsonRequest("MaterialMasterOptionUpdate"),
  [`POST ${procurementMaterial}/units`]: jsonRequest("KnowledgeUomCreateRequest"),
  [`PATCH ${procurementMaterial}/units/:id`]: jsonRequest("KnowledgeUomUpdateRequest"),
  [`POST ${procurementMaterial}/specification-masters`]: jsonRequest("MaterialSpecificationMasterCommand"),
  [`PUT ${procurementMaterial}/material-types/:materialTypeId/specification-mapping`]: jsonRequest("MaterialSpecificationMappingCommand"),
  [`POST ${procurementMaterial}/material-names`]: jsonRequest("MaterialNameCreate"),
  [`POST ${procurementMaterial}/main-lines/:mainLineId/attachments`]: {
    required: true, content: { "multipart/form-data": { schema: ref("MaterialConfigurationAttachmentUpload") } }
  },
  [`PATCH ${procurementMaterial}/material-types/:materialTypeId`]: jsonRequest("MaterialTypeLabelUpdate"),
  [`PUT ${procurementMaterial}/main-lines/:mainLineId/material-items/:itemId/vendor-prices`]: jsonRequest("MaterialVendorPriceUpsert"),
  [`PUT ${procurementMaterial}/main-lines/:mainLineId/revisions/:revisionId/material-items/:itemId/consumption`]: jsonRequest("MaterialConsumptionUpdate"),
  [`POST ${procurementMaterial}/material-types/:materialTypeId/specifications`]: jsonRequest("MaterialSpecificationCommand"),
  [`POST ${procurementMaterial}/workbook/preview`]: jsonRequest("MaterialCatalogueCommand"),
  [`POST ${procurementMaterial}/workbook/apply`]: jsonRequest("MaterialCatalogueApply"),
  [`POST ${procurementMaterial}/main-lines/:mainLineId/workbook/preview`]: jsonRequest("MaterialWorkbookCommand"),
  [`POST ${procurementMaterial}/main-lines/:mainLineId/workbook/apply`]: jsonRequest("MaterialWorkbookApply"),
  [`POST ${procurementMaterial}/material-options`]: jsonRequest("KnowledgeMaterialOptionCreateRequest"),
  [`PUT ${procurementMaterial}/main-lines/:mainLineId/revisions/:revisionId/material-configuration`]: jsonRequest("ProcurementMaterialUpdateRequest"),
  [`POST ${admin}/material-options`]: jsonRequest("KnowledgeMaterialOptionCreateRequest"),
  [`PUT ${admin}/main-lines/:mainLineId/revisions/:revisionId/material-configuration`]: jsonRequest("KnowledgeMaterialUpdateRequest"),
  [`POST ${admin}/baskets/:basketId/sub-baskets/:subBasketId/margins/apply`]: jsonRequest("KnowledgeApplySubBasketMarginsRequest"),
  [`POST ${admin}/baskets/:basketId/sub-baskets/:subBasketId/margins/preview`]: jsonRequest("KnowledgeMarginPreviewInput"),
  [`POST ${admin}/baskets/:basketId/sub-baskets/:subBasketId/margins/defaults`]: jsonRequest("KnowledgeMarginDefaultsInput"),
  [`POST ${admin}/baskets/:basketId/sub-baskets/:subBasketId/margins/approve`]: jsonRequest("KnowledgeMarginApprovalInput"),
  [`POST ${admin}/quality-control-options`]: jsonRequest("KnowledgeQualityControlOptionCreateRequest"),
  [`POST ${admin}/baskets`]: jsonRequest("KnowledgeBasketCreateRequest"),
  [`PATCH ${admin}/baskets/:basketId`]: jsonRequest("KnowledgeBasketUpdateRequest"),
  [`PUT ${admin}/baskets/:basketId/quality`]: jsonRequest("KnowledgeBasketQualityUpdateRequest"),
  [`DELETE ${admin}/baskets/:basketId`]: jsonRequest("KnowledgePermanentDeleteBasketRequest"),
  [`POST ${admin}/baskets/:basketId/sub-baskets`]: jsonRequest("KnowledgeSubBasketCreateRequest"),
  [`PATCH ${admin}/baskets/:basketId/sub-baskets/:subBasketId`]: jsonRequest("KnowledgeSubBasketUpdateRequest"),
  [`DELETE ${admin}/baskets/:basketId/sub-baskets/:subBasketId`]: jsonRequest("KnowledgePermanentDeleteSubBasketRequest"),
  [`POST ${admin}/baskets/:basketId/main-lines`]: jsonRequest("KnowledgeMainLineCreateRequest"),
  [`PATCH ${admin}/main-lines/:mainLineId`]: jsonRequest("KnowledgeMainLineUpdateRequest"),
  [`DELETE ${admin}/main-lines/:mainLineId`]: jsonRequest("KnowledgeMainLineDeleteRequest"),
  [`POST ${admin}/main-lines/:mainLineId/revisions`]: jsonRequest("KnowledgeRevisionCreateRequest"),
  [`PUT ${admin}/main-lines/:mainLineId/revisions/:revisionId/sections/:sectionKey`]: jsonRequest("KnowledgeSectionUpdateRequest"),
  [`POST ${admin}/main-lines/:mainLineId/revisions/:revisionId/initialize-tier-descriptions`]: jsonRequest("KnowledgeTierDescriptionInitializationRequest"),
  [`POST ${admin}/main-lines/:mainLineId/revisions/:revisionId/activate`]: jsonRequest("KnowledgeActivationRequest"),
  [`POST ${admin}/main-lines/:mainLineId/deactivate`]: jsonRequest("KnowledgeExpectedVersionRequest"),
  [`POST ${admin}/main-lines/:mainLineId/duplicate`]: jsonRequest("KnowledgeDuplicateRequest"),
  [`POST ${admin}/preview`]: jsonRequest("KnowledgePreviewRequest"),
  "POST /ai-estimator-knowledge/context": jsonRequest("KnowledgeContextRequest"),
  ...Object.fromEntries(masterFamilies.flatMap((family) => {
    const createName = family === "uoms"
      ? "KnowledgeUomCreateRequest"
      : family === "taxes"
        ? "KnowledgeTaxCreateRequest"
        : family === "surfaces"
          ? "KnowledgeSurfaceCreateRequest"
        : "KnowledgeMasterCreateRequest";
    const updateName = family === "uoms"
      ? "KnowledgeUomUpdateRequest"
      : family === "taxes"
        ? "KnowledgeTaxUpdateRequest"
        : family === "surfaces"
          ? "KnowledgeSurfaceUpdateRequest"
        : "KnowledgeMasterUpdateRequest";
    return [
      [`POST ${admin}/${family}`, jsonRequest(createName)],
      [`PATCH ${admin}/${family}/:id`, jsonRequest(updateName)],
      [`DELETE ${admin}/${family}/:id`, jsonRequest("KnowledgeArchiveRequest")]
    ];
  }))
};

export const AI_ESTIMATOR_KNOWLEDGE_RESPONSE_SCHEMAS: Readonly<Record<string, string>> = {
  [`GET ${procurementMaterial}/master-options`]: "MaterialMasterOptionPage",
  [`PATCH ${procurementMaterial}/master-options/:optionId`]: "MaterialMasterOption",
  [`PATCH ${procurementMaterial}/units/:id`]: "KnowledgeMaster",
  [`GET ${procurementMaterial}/specification-masters`]: "MaterialSpecificationMasterPage",
  [`POST ${procurementMaterial}/specification-masters`]: "MaterialSpecificationMaster",
  [`PUT ${procurementMaterial}/material-types/:materialTypeId/specification-mapping`]: "MaterialSpecificationList",
  [`PATCH ${procurementMaterial}/material-types/:materialTypeId`]: "KnowledgeMaterialOption",
  [`GET ${procurementMaterial}/main-lines/:mainLineId/material-items/:itemId/vendor-prices`]: "MaterialVendorPriceList",
  [`PUT ${procurementMaterial}/main-lines/:mainLineId/material-items/:itemId/vendor-prices`]: "MaterialVendorPriceList",
  [`GET ${procurementMaterial}/material-names`]: "MaterialNameList",
  [`POST ${procurementMaterial}/material-names`]: "MaterialName",
  [`GET ${procurementMaterial}/units`]: "MaterialUnitList",
  [`POST ${procurementMaterial}/main-lines/:mainLineId/attachments`]: "MaterialConfigurationAttachment",
  [`GET ${procurementMaterial}/baskets`]: "ProcurementMaterialBasketPage",
  [`GET ${procurementMaterial}/baskets/:basketId/sub-baskets`]: "KnowledgeSubBasketPage",
  [`GET ${procurementMaterial}/baskets/:basketId/main-lines`]: "KnowledgeMainLinePage",
  [`GET ${procurementMaterial}/main-lines/:mainLineId`]: "ProcurementMaterialDetail",
  [`GET ${procurementMaterial}/material-options`]: "KnowledgeMaterialOptionList",
  [`POST ${procurementMaterial}/material-options`]: "KnowledgeMaterialOption",
  [`GET ${procurementMaterial}/material-types/:materialTypeId/specifications`]: "MaterialSpecificationList",
  [`PUT ${procurementMaterial}/main-lines/:mainLineId/revisions/:revisionId/material-items/:itemId/consumption`]: "ProcurementMaterialDetail",
  [`POST ${procurementMaterial}/material-types/:materialTypeId/specifications`]: "MaterialSpecificationList",
  [`GET ${procurementMaterial}/workbook`]: "MaterialCatalogueExport",
  [`POST ${procurementMaterial}/workbook/preview`]: "MaterialWorkbookPreview",
  [`POST ${procurementMaterial}/workbook/apply`]: "MaterialWorkbookApplyResult",
  [`GET ${procurementMaterial}/main-lines/:mainLineId/workbook`]: "MaterialWorkbookExport",
  [`POST ${procurementMaterial}/main-lines/:mainLineId/workbook/preview`]: "MaterialWorkbookPreview",
  [`POST ${procurementMaterial}/main-lines/:mainLineId/workbook/apply`]: "MaterialWorkbookApplyResult",
  [`GET ${procurementMaterial}/main-lines/:mainLineId/workbook/history`]: "MaterialWorkbookHistory",
  [`PUT ${procurementMaterial}/main-lines/:mainLineId/revisions/:revisionId/material-configuration`]: "ProcurementMaterialDetail",
  [`GET ${admin}/material-options`]: "KnowledgeMaterialOptionList",
  [`POST ${admin}/material-options`]: "KnowledgeMaterialOption",
  [`PUT ${admin}/main-lines/:mainLineId/revisions/:revisionId/material-configuration`]: "KnowledgeItemDetail",
  [`GET ${admin}/specification-item-names`]: "KnowledgeSpecificationItemNameList",
  [`GET ${admin}/quality-control-options`]: "KnowledgeQualityControlOptionList",
  [`POST ${admin}/quality-control-options`]: "KnowledgeQualityControlOption",
  [`GET ${admin}/baskets/:basketId/sub-baskets`]: "KnowledgeSubBasketPage",
  [`POST ${admin}/baskets/:basketId/sub-baskets`]: "KnowledgeSubBasket",
  [`PATCH ${admin}/baskets/:basketId/sub-baskets/:subBasketId`]: "KnowledgeSubBasket",
  [`GET ${admin}/baskets/:basketId/sub-baskets/:subBasketId/margins`]: "KnowledgeSubBasketMarginSummary",
  [`POST ${admin}/baskets/:basketId/sub-baskets/:subBasketId/margins/apply`]: "KnowledgeApplySubBasketMarginsResult",
  [`GET ${admin}/baskets/:basketId/sub-baskets/:subBasketId/margins/matrix`]: "KnowledgeMarginMatrix",
  [`POST ${admin}/baskets/:basketId/sub-baskets/:subBasketId/margins/preview`]: "KnowledgeMarginPreview",
  [`POST ${admin}/baskets/:basketId/sub-baskets/:subBasketId/margins/defaults`]: "KnowledgeMarginCommitResult",
  [`POST ${admin}/baskets/:basketId/sub-baskets/:subBasketId/margins/approve`]: "KnowledgeMarginCommitResult",
  [`GET ${admin}/baskets/:basketId/sub-baskets/:subBasketId/deletion-impact`]: "KnowledgeSubBasketDeletionImpact",
  [`DELETE ${admin}/baskets/:basketId/sub-baskets/:subBasketId`]: "KnowledgePermanentDeleteSubBasketResult",
  [`GET ${admin}/baskets`]: "KnowledgeBasketPage",
  [`POST ${admin}/baskets`]: "KnowledgeBasket",
  [`PATCH ${admin}/baskets/:basketId`]: "KnowledgeBasket",
  [`GET ${admin}/baskets/:basketId/quality`]: "KnowledgeBasketQuality",
  [`PUT ${admin}/baskets/:basketId/quality`]: "KnowledgeBasketQuality",
  [`DELETE ${admin}/baskets/:basketId`]: "KnowledgePermanentDeleteBasketResult",
  [`GET ${admin}/baskets/:basketId/deletion-impact`]: "KnowledgeBasketDeletionImpact",
  [`GET ${admin}/baskets/:basketId/main-lines`]: "KnowledgeMainLinePage",
  [`POST ${admin}/baskets/:basketId/main-lines`]: "KnowledgeItemDetail",
  [`PATCH ${admin}/main-lines/:mainLineId`]: "KnowledgeItemDetail",
  [`DELETE ${admin}/main-lines/:mainLineId`]: "KnowledgeMainLineDeletionResult",
  [`GET ${admin}/items`]: "KnowledgeItemPage",
  [`GET ${admin}/main-lines/:mainLineId`]: "KnowledgeItemDetail",
  [`GET ${admin}/main-lines/:mainLineId/history`]: "KnowledgeRevisionPage",
  [`POST ${admin}/main-lines/:mainLineId/revisions`]: "KnowledgeRevision",
  [`GET ${admin}/main-lines/:mainLineId/revisions/:revisionId/sections/:sectionKey`]: "KnowledgeSectionEnvelope",
  [`PUT ${admin}/main-lines/:mainLineId/revisions/:revisionId/sections/:sectionKey`]: "KnowledgeSectionMutationEnvelope",
  [`POST ${admin}/main-lines/:mainLineId/revisions/:revisionId/initialize-tier-descriptions`]: "KnowledgeTierDescriptionInitializationResult",
  [`POST ${admin}/main-lines/:mainLineId/revisions/:revisionId/activate`]: "KnowledgeItemDetail",
  [`POST ${admin}/main-lines/:mainLineId/deactivate`]: "KnowledgeItemDetail",
  [`POST ${admin}/main-lines/:mainLineId/duplicate`]: "KnowledgeItemDetail",
  [`POST ${admin}/preview`]: "KnowledgePreview",
  "POST /ai-estimator-knowledge/context": "KnowledgeContext",
  ...Object.fromEntries(masterFamilies.flatMap((family) => {
    const itemSchema = family === "priorities"
      ? "KnowledgePriority"
      : family === "surfaces"
        ? "KnowledgeSurface"
        : "KnowledgeMaster";
    const pageResponseSchema = family === "priorities"
      ? "KnowledgePriorityPage"
      : family === "surfaces"
        ? "KnowledgeSurfacePage"
        : "KnowledgeMasterPage";
    return [
      [`GET ${admin}/${family}`, pageResponseSchema],
      [`POST ${admin}/${family}`, itemSchema],
      [`PATCH ${admin}/${family}/:id`, itemSchema],
      [`DELETE ${admin}/${family}/:id`, itemSchema]
    ];
  }))
};

export const AI_ESTIMATOR_KNOWLEDGE_OPERATION_SUMMARIES: Readonly<Record<string, string>> = {
  [`GET ${procurementMaterial}/master-options`]: "Search configured material categories and their types",
  [`POST ${procurementMaterial}/master-options`]: "Create a material category or type",
  [`PATCH ${procurementMaterial}/master-options/:optionId`]: "Update a material category or type",
  [`POST ${procurementMaterial}/units`]: "Create a reusable material or pack unit",
  [`PATCH ${procurementMaterial}/units/:id`]: "Update a reusable material or pack unit",
  [`GET ${procurementMaterial}/specification-masters`]: "List reusable specification records",
  [`POST ${procurementMaterial}/specification-masters`]: "Save a specification master or request",
  [`PUT ${procurementMaterial}/material-types/:materialTypeId/specification-mapping`]: "Save a material type mapping draft",
  [`GET ${procurementMaterial}/workbook/reference.pdf`]: "Download the workbook operator guide",
  [`PATCH ${procurementMaterial}/material-types/:materialTypeId`]: "Update a Material Type label",
  [`GET ${procurementMaterial}/main-lines/:mainLineId/material-items/:itemId/vendor-prices`]: "List material vendor prices",
  [`PUT ${procurementMaterial}/main-lines/:mainLineId/material-items/:itemId/vendor-prices`]: "Save a material vendor price",
  [`GET ${procurementMaterial}/material-types/:materialTypeId/specifications`]: "List material specification revisions",
  [`PUT ${procurementMaterial}/main-lines/:mainLineId/revisions/:revisionId/material-items/:itemId/consumption`]: "Save the Work consumption rule for a material variant",
  [`POST ${procurementMaterial}/material-types/:materialTypeId/specifications`]: "Save or change a material specification revision",
  [`GET ${procurementMaterial}/workbook`]: "Export saved materials across Main Baskets",
  [`POST ${procurementMaterial}/workbook/preview`]: "Validate catalogue material workbook rows",
  [`POST ${procurementMaterial}/workbook/apply`]: "Apply catalogue material workbook rows",
  [`GET ${procurementMaterial}/main-lines/:mainLineId/workbook`]: "Export a Main Line material workbook",
  [`POST ${procurementMaterial}/main-lines/:mainLineId/workbook/preview`]: "Validate material workbook rows",
  [`POST ${procurementMaterial}/main-lines/:mainLineId/workbook/apply`]: "Apply material workbook rows",
  [`GET ${procurementMaterial}/main-lines/:mainLineId/workbook/history`]: "List material workbook imports",
  [`GET ${procurementMaterial}/material-names`]: "List reusable Material Names",
  [`POST ${procurementMaterial}/material-names`]: "Register or reuse a Material Name",
  [`GET ${procurementMaterial}/units`]: "List Material and Pack Units",
  [`POST ${procurementMaterial}/main-lines/:mainLineId/attachments`]: "Upload a material configuration attachment",
  [`GET ${procurementMaterial}/main-lines/:mainLineId/attachments/:attachmentId`]: "Read a material configuration attachment",
  [`GET ${procurementMaterial}/baskets`]: "List material catalogue Main Baskets",
  [`GET ${procurementMaterial}/baskets/:basketId/sub-baskets`]: "List material catalogue Sub Baskets",
  [`GET ${procurementMaterial}/baskets/:basketId/main-lines`]: "List material catalogue Main Lines",
  [`GET ${procurementMaterial}/main-lines/:mainLineId`]: "Read shared Main Line materials",
  [`GET ${procurementMaterial}/material-options`]: "List shared Material options",
  [`POST ${procurementMaterial}/material-options`]: "Create or reuse a shared Material option",
  [`PUT ${procurementMaterial}/main-lines/:mainLineId/revisions/:revisionId/material-configuration`]: "Save shared Main Line material items",
  [`GET ${admin}/material-options`]: "List reusable Material options and the current item's saved Work brands",
  [`POST ${admin}/material-options`]: "Create or reuse a Material option",
  [`PUT ${admin}/main-lines/:mainLineId/revisions/:revisionId/material-configuration`]: "Save draft configuration category and Material fields",
  [`GET ${admin}/quality-control-options`]: "List reusable Quality Control values by kind",
  [`GET ${admin}/specification-item-names`]: "Find reusable specification names from current saved Configuration",
  [`POST ${admin}/quality-control-options`]: "Create an append-only reusable Quality Control value",
  [`GET ${admin}/baskets/:basketId/sub-baskets`]: "List a Main Basket’s Sub Baskets",
  [`POST ${admin}/baskets/:basketId/sub-baskets`]: "Create a Sub Basket",
  [`PATCH ${admin}/baskets/:basketId/sub-baskets/:subBasketId`]: "Rename a Sub Basket with contextual lifecycle validation",
  [`GET ${admin}/baskets/:basketId/sub-baskets/:subBasketId/margins`]: "Read margin defaults and mismatches for a Configuration scope",
  [`POST ${admin}/baskets/:basketId/sub-baskets/:subBasketId/margins/apply`]: "Restore reviewed Signature defaults on selected Main Lines",
  [`GET ${admin}/baskets/:basketId/sub-baskets/:subBasketId/margins/matrix`]: "Read tier defaults, exceptions and configuration issues",
  [`POST ${admin}/baskets/:basketId/sub-baskets/:subBasketId/margins/preview`]: "Review the impact of a tier margin change",
  [`POST ${admin}/baskets/:basketId/sub-baskets/:subBasketId/margins/defaults`]: "Save reviewed Sub-Basket tier margin defaults",
  [`POST ${admin}/baskets/:basketId/sub-baskets/:subBasketId/margins/approve`]: "Approve a saved Main Line margin for its matching tier",
  [`GET ${admin}/baskets/:basketId/sub-baskets/:subBasketId/deletion-impact`]: "Preview permanent Sub Basket deletion",
  [`DELETE ${admin}/baskets/:basketId/sub-baskets/:subBasketId`]: "Permanently delete a Sub Basket and its contents",
  [`GET ${admin}/baskets`]: "List knowledge Baskets",
  [`POST ${admin}/baskets`]: "Create a knowledge Basket",
  [`PATCH ${admin}/baskets/:basketId`]: "Update a knowledge Basket",
  [`GET ${admin}/baskets/:basketId/quality`]: "Read the shared Main Basket quality checklist",
  [`PUT ${admin}/baskets/:basketId/quality`]: "Save an immutable shared Main Basket quality checklist revision",
  [`DELETE ${admin}/baskets/:basketId`]: "Permanently delete a knowledge Basket and everything in it",
  [`GET ${admin}/baskets/:basketId/deletion-impact`]: "Read permanent-deletion impact for a knowledge Basket",
  [`GET ${admin}/baskets/:basketId/main-lines`]: "List a Basket's Main Lines",
  [`POST ${admin}/baskets/:basketId/main-lines`]: "Create a Main Line and Draft revision",
  [`PATCH ${admin}/main-lines/:mainLineId`]: "Update a knowledge Main Line",
  [`DELETE ${admin}/main-lines/:mainLineId`]: "Permanently delete a knowledge Main Line and its revisions",
  [`GET ${admin}/items`]: "Search estimation knowledge items",
  [`GET ${admin}/main-lines/:mainLineId`]: "Read an estimation knowledge item",
  [`GET ${admin}/main-lines/:mainLineId/history`]: "Read estimation knowledge revision history",
  [`POST ${admin}/main-lines/:mainLineId/revisions`]: "Create a Draft knowledge revision",
  [`GET ${admin}/main-lines/:mainLineId/revisions/:revisionId/sections/:sectionKey`]: "Read a revision section",
  [`PUT ${admin}/main-lines/:mainLineId/revisions/:revisionId/sections/:sectionKey`]: "Update a Draft revision section",
  [`POST ${admin}/main-lines/:mainLineId/revisions/:revisionId/initialize-tier-descriptions`]: "Initialize missing Draft tier descriptions from saved wording",
  [`POST ${admin}/main-lines/:mainLineId/revisions/:revisionId/activate`]: "Activate a Draft knowledge revision",
  [`POST ${admin}/main-lines/:mainLineId/deactivate`]: "Deactivate an estimation knowledge item",
  [`POST ${admin}/main-lines/:mainLineId/duplicate`]: "Duplicate an estimation knowledge item",
  [`POST ${admin}/preview`]: "Calculate a deterministic knowledge preview",
  "POST /ai-estimator-knowledge/context": "Resolve Active AI estimator knowledge context",
  ...Object.fromEntries(masterFamilies.flatMap((family) => [
    [`GET ${admin}/${family}`, `List knowledge ${family}`],
    [`POST ${admin}/${family}`, `Create a knowledge ${family.slice(0, -1)}`],
    [`PATCH ${admin}/${family}/:id`, `Update a knowledge ${family.slice(0, -1)}`],
    [`DELETE ${admin}/${family}/:id`, `Archive a knowledge ${family.slice(0, -1)}`]
  ]))
};

export const AI_ESTIMATOR_KNOWLEDGE_PAGINATION_OPERATIONS = new Set<string>([
  `GET ${procurementMaterial}/baskets`,
  `GET ${procurementMaterial}/baskets/:basketId/sub-baskets`,
  `GET ${procurementMaterial}/baskets/:basketId/main-lines`,
  `GET ${admin}/baskets/:basketId/sub-baskets`,
  `GET ${admin}/baskets`,
  `GET ${admin}/baskets/:basketId/main-lines`,
  `GET ${admin}/items`,
  `GET ${admin}/main-lines/:mainLineId/history`,
  ...masterFamilies.map((family) => `GET ${admin}/${family}`)
]);

const searchParameter = {
  name: "search",
  in: "query",
  required: false,
  schema: { type: "string", minLength: 1, maxLength: 240 }
} as const;
const includeArchivedParameter = {
  name: "includeArchived",
  in: "query",
  required: false,
  schema: { type: "boolean", default: false }
} as const;
const masterStatusParameter = {
  name: "status",
  in: "query",
  required: false,
  schema: { type: "string", enum: [...AI_ESTIMATOR_KNOWLEDGE_MASTER_STATUSES] }
} as const;
const inHouseScope = {
  type: "string", enum: ["sub_basket"],
  description: "Use one In-house default per owning Sub-Basket and tier across its eligible cost components. Omit for the legacy component contract."
};
const inHouseScopeParameter = { name: "inHouseScope", in: "query", required: false, schema: inHouseScope };

export const AI_ESTIMATOR_KNOWLEDGE_QUERY_PARAMETERS: Readonly<
  Record<string, readonly OpenApiObject[]>
> = {
  [`GET ${procurementMaterial}/master-options`]: [
    { name: "kind", in: "query", required: true, schema: { enum: ["material_category", "material_type"] } },
    ...["categoryId", "selectedId", "q"].map(name => ({ name, in: "query", schema: { type: "string" } })),
    ...["limit", "offset"].map(name => ({ name, in: "query", schema: { type: "integer" } })),
    ...["includeInactive", "includeUnlinked"].map(name => ({ name, in: "query", schema: { type: "boolean" } }))
  ],
  [`GET ${procurementMaterial}/specification-masters`]: [
    { name: "kind", in: "query", required: true, schema: { enum: ["group", "field", "request"] } },
    ...["limit", "offset"].map(name => ({ name, in: "query", schema: { type: "integer" } }))
  ],
  [`GET ${procurementMaterial}/material-names`]: [
    { name: "id", in: "query", schema: { type: "string", minLength: 1, maxLength: 160 } },
    { name: "categoryId", in: "query", schema: { type: "string", minLength: 1, maxLength: 160 } },
    { name: "materialTypeId", in: "query", schema: { type: "string", minLength: 1, maxLength: 160 } },
    { name: "search", in: "query", schema: { type: "string", minLength: 1, maxLength: 200 } }
  ],
  [`GET ${procurementMaterial}/material-options`]: [
    { name: "kind", in: "query", required: true, schema: { type: "string", enum: ["brand", "material_type", "pack_size", "material_category"] } },
    { name: "mainLineId", in: "query", required: false, schema: { type: "string", minLength: 1, maxLength: 160 }, description: "Include saved Work brands from this current Configuration item." }
  ],
  [`GET ${procurementMaterial}/baskets`]: [searchParameter, masterStatusParameter, includeArchivedParameter],
  [`GET ${procurementMaterial}/baskets/:basketId/sub-baskets`]: [searchParameter],
  [`GET ${procurementMaterial}/baskets/:basketId/main-lines`]: [searchParameter, includeArchivedParameter,
    { name: "subBasketId", in: "query", schema: { type: "string", minLength: 1, maxLength: 128 } },
    { name: "ungrouped", in: "query", schema: { type: "boolean" }, description: "List Main Lines without a Sub Basket. Mutually exclusive with subBasketId." }
  ],
  [`GET ${admin}/material-options`]: [
    { name: "kind", in: "query", required: true, schema: { type: "string", enum: ["brand", "material_type", "pack_size", "material_category"] } },
    { name: "mainLineId", in: "query", required: false, schema: { type: "string", minLength: 1, maxLength: 160 }, description: "Include saved Work brands from this current Configuration item." }
  ],
  [`GET ${admin}/main-lines/:mainLineId/revisions/:revisionId/sections/:sectionKey`]: [{ name: "modeTier", in: "query", required: false, schema: { type: "string", enum: [...KNOWLEDGE_MODE_CONFIGURATION_SCOPES], default: "signature" }, description: "Configuration scope for advanced and pricing. Explicit default has separate settings; omitted scope remains Signature. Other sections support Signature only." }],
  [`GET ${admin}/baskets/:basketId/sub-baskets/:subBasketId/margins`]: [{ name: "modeTier", in: "query", required: false, schema: { type: "string", enum: [...KNOWLEDGE_MODE_CONFIGURATION_SCOPES], default: "signature" } }, inHouseScopeParameter],
  [`GET ${admin}/baskets/:basketId/sub-baskets/:subBasketId/margins/matrix`]: [inHouseScopeParameter],
  [`GET ${admin}/quality-control-options`]: [{
    name: "kind",
    in: "query",
    required: true,
    schema: { type: "string", enum: [...AI_ESTIMATOR_KNOWLEDGE_QUALITY_CONTROL_OPTION_KINDS] },
    description: "Returns only custom reusable values of this kind. Built-in values remain code-defined."
  }],
  [`GET ${admin}/specification-item-names`]: [
    { name: "search", in: "query", required: false, schema: { type: "string", maxLength: 240 }, description: "Normalized substring search; empty returns all names." },
    { name: "checkName", in: "query", required: false, schema: { type: "string", minLength: 1, maxLength: 240 }, description: "Checks exact and similar spellings across the entire catalog, independently of search and pagination." },
    { name: "limit", in: "query", required: false, schema: { type: "integer", minimum: 1, maximum: 100, default: 20 } },
    { name: "offset", in: "query", required: false, schema: { type: "integer", minimum: 0, maximum: Number.MAX_SAFE_INTEGER, default: 0 } }
  ],
  [`GET ${admin}/baskets/:basketId/sub-baskets`]: [searchParameter],
  [`GET ${admin}/baskets`]: [searchParameter, masterStatusParameter, includeArchivedParameter],
  [`GET ${admin}/baskets/:basketId/main-lines`]: [searchParameter, includeArchivedParameter],
  [`GET ${admin}/items`]: [
    searchParameter,
    ...["basketId", "priorityId", "modeId", "surfaceId", "uomId", "vendorId"].map((name) => ({
      name,
      in: "query",
      required: false,
      schema: { type: "string", minLength: 1, maxLength: 128 }
    })),
    {
      name: "status",
      in: "query",
      required: false,
      schema: { type: "string", enum: [...AI_ESTIMATOR_KNOWLEDGE_ITEM_STATUSES] }
    }
  ],
  ...Object.fromEntries(masterFamilies.map((family) => [
    `GET ${admin}/${family}`,
    [searchParameter, masterStatusParameter, includeArchivedParameter, ...(family === "vendors" ? [{
      name: "effectiveStatus", in: "query", required: false,
      schema: { type: "string", enum: ["active", "under_review", "inactive", "archived"] },
      description: "Filter by derived availability after induction, KPI and verification gates. `status` remains the stored lifecycle filter."
    }, {
      name: "includeDirectoryOverview", in: "query", required: false,
      schema: { type: "boolean", default: false },
      description: "When true, include global non-archived vendor counts independently of all list filters and pagination. Omitted or false preserves the standard page response."
    }] : [])]
  ]))
};

const id = { type: "string", minLength: 1, maxLength: 128 } as const;
const pricingBrandId = {
  type: "string",
  minLength: 1,
  maxLength: 240,
  pattern: "^(?:\\S(?:.*\\S)?)$"
} as const;
const specificationBrandId = {
  ...pricingBrandId,
  description: "Stable reference to one local Brand in this Pricing payload's brands array. This is not a reusable Vendor master ID."
} as const;
const specificationBrandIds = {
  type: "array",
  minItems: 0,
  maxItems: AI_ESTIMATOR_KNOWLEDGE_MAX_ARRAY_ITEMS,
  uniqueItems: true,
  items: specificationBrandId,
  description: "Ordered stable references to local Brands in this Pricing payload. Each ID must resolve exactly once. Mutually exclusive with brandId; omit for no selection, use brandId for one selection, and brandIds for multiple selections when writing."
} as const;
const shortText = { type: "string", minLength: 1, maxLength: 240 } as const;
const version = { type: "integer", minimum: 1 } as const;
const dateTime = { type: "string", format: "date-time" } as const;
const nullableDateTime = { ...dateTime, nullable: true } as const;
const decimal = { type: "string", minLength: 1, maxLength: 64, pattern: "^(0|[1-9][0-9]*)(\\.[0-9]+)?$" } as const;
const description = { type: "string", minLength: 1, maxLength: 4_000, nullable: true } as const;
const displayOrder = {
  type: "integer",
  minimum: 0,
  maximum: Number.MAX_SAFE_INTEGER
} as const;
const createDisplayOrder = {
  ...displayOrder,
  deprecated: true,
  description:
    "Assigned automatically after existing values when omitted. Explicit values remain temporarily accepted for backward compatibility."
} as const;
const editableDisplayOrder = {
  ...displayOrder,
  description: "Optional explicit display position used when manually reordering an existing value."
} as const;
const masterStatus = { type: "string", enum: [...AI_ESTIMATOR_KNOWLEDGE_MASTER_STATUSES] } as const;
const sectionApplicability = { type: "string", enum: [...AI_ESTIMATOR_KNOWLEDGE_SECTION_APPLICABILITY] } as const;

const actorMetadata = {
  createdById: id,
  updatedById: id,
  createdAt: dateTime,
  updatedAt: dateTime
} as const;

const unitMetadata = {
  purposes: { type: "array", minItems: 1, maxItems: 3, uniqueItems: true, items: { type: "string", enum: ["work", "material", "pack"] } },
  dimension: { type: "string" }, baseFactor: { type: "string" }
} as const;
const masterProperties = {
  id,
  version,
  masterType: { type: "string", enum: [...masterFamilies] },
  code: { type: "string", minLength: 1, maxLength: 64 },
  name: { type: "string", minLength: 1, maxLength: 240 },
  description,
  displayOrder,
  status: masterStatus,
  decimalScale: { type: "integer", minimum: 0, maximum: 3 },
  ...unitMetadata,
  ...actorMetadata
} as const;

const masterCreateRequestProperties = {
  code: masterProperties.code,
  name: masterProperties.name,
  description,
  displayOrder: createDisplayOrder,
  status: { type: "string", enum: ["active", "inactive"] }
} as const;
const masterUpdateRequestProperties = {
  code: masterProperties.code,
  name: masterProperties.name,
  description,
  displayOrder: editableDisplayOrder,
  status: { type: "string", enum: ["active", "inactive"] }
} as const;
const masterRequiredProperties = Object.keys(masterProperties).filter(
  (key) => key !== "decimalScale" && !Object.hasOwn(unitMetadata, key)
);
const priorityProperties = {
  ...Object.fromEntries(
    Object.entries(masterProperties).filter(([key]) => key !== "decimalScale" && !Object.hasOwn(unitMetadata, key))
  ),
  masterType: { type: "string", enum: ["priorities"] },
  semanticTier: {
    type: "string",
    enum: [...AI_ESTIMATOR_KNOWLEDGE_PRIORITY_SEMANTIC_TIERS],
    readOnly: true,
    description: "Backend-owned canonical Priority meaning. Omitted for legacy or non-canonical Priority masters."
  }
} as const;
const surfaceProperties = {
  ...Object.fromEntries(
    Object.entries(masterProperties).filter(([key]) => key !== "decimalScale" && !Object.hasOwn(unitMetadata, key))
  ),
  masterType: { type: "string", enum: ["surfaces"] }
} as const;

const amountComponent = {
  type: "object",
  additionalProperties: false,
  required: ["amountPaise", "basisAmountPaise", "rateBps"],
  properties: {
    amountPaise: { type: "integer", minimum: 0 },
    basisAmountPaise: { type: "integer", minimum: 0 },
    rateBps: { type: "integer", minimum: 0, nullable: true }
  }
} as const;

const materialConfigurationProperties = {
    description: { type: "string", minLength: 1, maxLength: 4000 },
    brandId: { type: "string", minLength: 1, maxLength: 160 },
    packSize: { type: "string", minLength: 1, maxLength: 200 },
    minimumOrderQuantity: { type: "integer", minimum: 1, maximum: Number.MAX_SAFE_INTEGER },
    verificationBeforeDelivery: { type: "boolean" }, verificationAfterDelivery: { type: "boolean" },
    beforeDeliveryResponsibleRoles: ref("MaterialVerificationOwners"), afterDeliveryResponsibleRoles: ref("MaterialVerificationOwners"),
    details: ref("MaterialConfigurationDetails"),
    leadTime: { type: "string", enum: ["under_1_day", "under_3_days", "under_7_days", "15_days"] },
    stockCheckRequired: { type: "boolean" }, materialTypeId: { type: "string", minLength: 1, maxLength: 160 },
    specification: ref("MaterialSpecificationValues"),
    packQuantity: ref("MaterialPackQuantity"),
    materialGroupId: { type: "string" },
    consumption: ref("MaterialConsumptionRule"),
    pricePaise: { type: "integer", minimum: 0, maximum: Number.MAX_SAFE_INTEGER }
  } as const;

const materialDecimal = { type: "string", pattern: "^(?:0|[1-9][0-9]*)(?:[.][0-9]+)?$" } as const;
const materialFields = { type: "array", items: ref("MaterialSpecificationField") } as const;
const materialExpectedVersion = { type: "integer", minimum: 1, maximum: Number.MAX_SAFE_INTEGER } as const;
const { pricePaise: _materialPrice, ...procurementMaterialFields } = materialConfigurationProperties;
const { consumption: _consumeWrite, materialGroupId: _groupWrite, ...materialWriteFields } = materialConfigurationProperties;
const { pricePaise: _procurementPriceWrite, ...procurementWriteFields } = materialWriteFields;
const { brandId: _brand, materialTypeId: _type, ...procurementBrandDetails } = procurementWriteFields;

const { materialGroupId: _workbookGroup, consumption: _workbookConsumption, ...workbookFields } = procurementMaterialFields;
const stringList = { type: "array", items: { type: "string" } } as const;
const materialProductFields = {
  code: { type: "string" }, model: { type: "string" }, sizes: stringList, finishes: stringList, variants: stringList,
  catalogueId: id, datasheetId: id, warrantyMonths: { type: "integer", minimum: 0 }
} as const;
const materialCommercialFields = {
  referencePricePaise: { type: "integer", minimum: 0 }, priceBasis: { type: "string", enum: ["per_pack", "per_unit"] },
  gstBps: { type: "integer", minimum: 0 }, validFrom: { type: "string", format: "date" }, validTo: { type: "string", format: "date" },
  paymentTerms: { type: "string" }
} as const;
const materialDetailsFields = {
  sku: { type: "string" }, imageId: id, leadTimeDays: { type: "integer", minimum: 0 },
  product: ref("MaterialProductDetails"), quality: ref("MaterialQualityDetails"), delivery: ref("MaterialDeliveryDetails")
} as const;
const materialSpecificationValue = { oneOf: [{ type: "string" }, { type: "boolean" }, stringList] } as const;
const workbookLabelFields = {
  packQuantityAmount: { ...materialDecimal, description: "Positive quantity in the selected Material Unit; mutually exclusive with legacy packQuantity." },
  brandName: { type: "string", minLength: 1, maxLength: 200 },
  materialTypeName: { type: "string", minLength: 1, maxLength: 200 },
  specificationByLabel: { type: "object", maxProperties: 50, additionalProperties: {
    ...materialSpecificationValue
  } },
  materialName: { type: "string" }, materialCategoryName: { type: "string" },
  materialUnitName: { type: "string" }, packUnitName: { type: "string" },
  beforeDeliveryResponsibleRoles: ref("MaterialVerificationOwners"),
  afterDeliveryResponsibleRoles: ref("MaterialVerificationOwners"),
  details: ref("MaterialWorkbookDetails"),
  brandProducts: { type: "object", additionalProperties: strictObject([], {
    product: ref("MaterialProductDetails"),
    specificationByLabel: { type: "object", additionalProperties: materialSpecificationValue }
  }) }
} as const;
const workbookRows = { type: "array", minItems: 1, maxItems: 100, items: ref("MaterialWorkbookRow") } as const;
const cataloguePath = {
  mainBasket: { type: "string", minLength: 1, maxLength: 240 },
  subBasket: { type: "string", maxLength: 240 },
  mainLine: { type: "string", minLength: 1, maxLength: 240 }
} as const;
const catalogueRows = { ...workbookRows, items: ref("MaterialCatalogueRow") } as const;

export const AI_ESTIMATOR_KNOWLEDGE_COMPONENT_SCHEMAS: Readonly<Record<string, OpenApiObject>> = {
  MaterialNameCreate: strictObject(["name", "categoryId", "materialTypeId"], {
    name: { type: "string", minLength: 1, maxLength: 200 }, categoryId: id, materialTypeId: id
  }),
  MaterialName: strictObject(["id", "name", "categoryId", "materialTypeId"], {
    id, name: { type: "string" }, categoryId: id, materialTypeId: id
  }),
  MaterialNameList: strictObject(["items"], { items: { type: "array", items: ref("MaterialName") } }),
  MaterialUnitList: strictObject(["items"], { items: { type: "array", items: strictObject(["id", "name", "code", "decimalScale"], {
    id, name: { type: "string" }, code: { type: "string" }, decimalScale: { type: "integer", minimum: 0, maximum: 3 }, ...unitMetadata
  }) } }),
  MaterialConfigurationAttachmentUpload: strictObject(["file"], { file: { type: "string", format: "binary" } }),
  MaterialConfigurationAttachment: strictObject(["id", "filename", "mimeType", "byteSize"], {
    id, filename: { type: "string" }, mimeType: { type: "string" }, byteSize: { type: "integer", minimum: 1 }
  }),
  MaterialVerificationOwners: {
    type: "array", uniqueItems: true, maxItems: 4, items: { type: "string", enum: ["designer", "procurement", "site_manager", "super_admin"] }
  },
  MaterialProductDetails: strictObject([], materialProductFields),
  MaterialCommercialDetails: strictObject([], {
    ...materialCommercialFields, preferredVendorId: id, alternativeVendorIds: { type: "array", items: id }
  }),
  MaterialQualityDetails: strictObject([], {
    sampleRequired: { type: "boolean" }, sampleApprovalRequired: { type: "boolean" }, inspectionRequired: { type: "boolean" },
    warrantyRequired: { type: "boolean" }, warrantyMonths: { type: "integer", minimum: 0 }, inspectionParameters: stringList,
    acceptanceCriteria: { type: "string" }, tolerance: { type: "string" }, replacementPolicy: { type: "string" }, requiredDocuments: stringList
  }),
  MaterialDeliveryDetails: strictObject([], {
    conditions: { type: "string" }, instructions: { type: "string" }, location: { type: "string" }, storage: { type: "string" }
  }),
  MaterialConfigurationDetails: strictObject([], {
    ...materialDetailsFields, materialId: id, categoryId: id, materialUnitId: id, packUnitId: id,
    commercial: ref("MaterialCommercialDetails")
  }),
  MaterialWorkbookDetails: strictObject([], {
    ...materialDetailsFields, commercial: strictObject([], { ...materialCommercialFields, preferredVendorName: { type: "string" }, alternativeVendorNames: stringList })
  }),
  MaterialTypeLabelUpdate: strictObject(["expectedName", "newName"], {
    expectedName: { type: "string", minLength: 1, maxLength: 200 }, newName: { type: "string", minLength: 1, maxLength: 200 }
  }),
  MaterialVendorPriceUpsert: strictObject(["expectedVersion", "vendorId", "pricePaise", "basis", "effectiveFrom", "effectiveTo"], {
    id, expectedVersion: { type: "integer", minimum: 0 }, vendorId: id, pricePaise: { type: "integer", minimum: 0 },
    basis: { type: "string", enum: ["per_pack", "per_unit"] },
    effectiveFrom: { type: "string", format: "date" }, effectiveTo: { type: "string", nullable: true, format: "date" }
  }),
  MaterialVendorPrice: strictObject(["id", "mainLineId", "itemId", "vendorId", "vendorName", "version", "pricePaise", "basis",
      "priceUnit", "packQuantity", "effectiveFrom", "effectiveTo", "updatedAt"], {
      id, mainLineId: id, itemId: id, vendorId: id, vendorName: { type: "string" }, version: materialExpectedVersion,
      pricePaise: { type: "integer", minimum: 0 }, basis: { type: "string", enum: ["per_pack", "per_unit"] },
      priceUnit: { type: "string" }, packQuantity: { anyOf: [ref("MaterialPackQuantity"), { type: "null" }] },
      effectiveFrom: { type: "string", format: "date" }, effectiveTo: { type: "string", nullable: true, format: "date" }, updatedAt: dateTime
    }),
  MaterialVendorPriceList: strictObject(["items"], { items: { type: "array", items: ref("MaterialVendorPrice") } }),
  MaterialMasterOption: strictObject(["id", "kind", "name", "active", "displayOrder", "version"], {
    id, kind: { enum: ["material_category", "material_type"] }, name: { type: "string" },
    categoryId: id, active: { type: "boolean" }, displayOrder: { type: "integer" }, version: { type: "integer", minimum: 0 }
  }),
  MaterialMasterOptionPage: strictObject(["items", "nextOffset"], {
    items: { type: "array", items: ref("MaterialMasterOption") }, selected: ref("MaterialMasterOption"), nextOffset: { type: ["integer", "null"] }
  }),
  MaterialMasterOptionCreate: strictObject(["kind", "name"], {
    kind: { enum: ["material_category", "material_type"] }, name: { type: "string" }, categoryId: id
  }),
  MaterialMasterOptionUpdate: strictObject(["expectedVersion"], {
    expectedVersion: { type: "integer", minimum: 0 }, name: { type: "string" }, categoryId: id, active: { type: "boolean" }, displayOrder: { type: "integer" }
  }),
  MaterialSpecificationMaster: strictObject(["id", "kind", "version", "value"], {
    id, kind: { enum: ["group", "field", "request"] }, version: materialExpectedVersion, value: { type: "object" }
  }),
  MaterialSpecificationMasterPage: strictObject(["items", "nextOffset"], {
    items: { type: "array", items: ref("MaterialSpecificationMaster") }, nextOffset: { type: ["integer", "null"] }
  }),
  MaterialSpecificationMasterCommand: { oneOf: [
    strictObject(["action", "id", "expectedVersion", "value"], {
      action: { enum: ["save_group", "save_field"] }, id, expectedVersion: { type: "integer", minimum: 0 }, value: { type: "object" }
    }),
    strictObject(["action", "value"], {
      action: { const: "request" }, value: strictObject(["title", "reason"], { title: { type: "string" }, reason: { type: "string" }, materialTypeId: id })
    }),
    strictObject(["action", "id", "expectedVersion", "decision"], {
      action: { const: "review" }, id, expectedVersion: materialExpectedVersion, decision: { enum: ["approved", "declined"] }, notes: { type: "string" }
    })
  ] },
  MaterialSpecificationMappingCommand: strictObject(["action", "expectedVersion", "categoryId", "mappings"], {
    action: { const: "save_mapping" }, expectedVersion: { type: "integer", minimum: 0 }, categoryId: id,
    mappings: { type: "array", maxItems: 50, items: strictObject(["fieldId"], {
      fieldId: id, required: { type: "boolean" }, unit: { type: "string" }, choiceIds: stringList, defaultValue: { oneOf: [...materialSpecificationValue.oneOf, { type: "null" }] },
      scope: { enum: ["material", "brand"] }, displayOrder: { type: "integer" }
    }) }
  }),
  MaterialSpecificationField: strictObject(["id", "label", "kind", "required"], {
    id, label: { type: "string" }, kind: { type: "string", enum: ["text", "decimal", "choice", "boolean", "multi_choice", "date", "measurement", "file"] },
    required: { type: "boolean" }, unit: { type: "string" }, minimum: materialDecimal, maximum: materialDecimal,
    helpText: { type: "string" }, displayOrder: { type: "integer", minimum: 0 }, active: { type: "boolean" },
    scope: { type: "string", enum: ["material", "brand"] }, groupLabel: { type: "string" }, groupOrder: { type: "integer" }, defaultValue: materialSpecificationValue,
    decimalPrecision: { type: "integer", minimum: 0, maximum: 18 }, minimumLength: { type: "integer" }, maximumLength: { type: "integer" },
    pattern: { type: "string" }, allowCustomValues: { type: "boolean" },
    choices: { type: "array", items: strictObject(["id", "label"], { id, label: { type: "string" } }) }
  }),
  MaterialSpecificationCommand: { oneOf: [
    ref("MaterialSpecificationMappingCommand"),
    strictObject(["action", "expectedVersion", "fields"], {
      action: { type: "string", const: "save_draft" }, expectedVersion: { type: "integer", minimum: 0 }, categoryId: id, fields: materialFields
    }),
    strictObject(["action", "expectedVersion", "definitionId"], {
      action: { type: "string", enum: ["activate", "retire"] }, expectedVersion: materialExpectedVersion, definitionId: id
    })
  ] },
  MaterialSpecificationList: strictObject(["items"], {
    items: { type: "array", items: strictObject(["id", "materialTypeId", "version", "revisionNumber", "status", "fields", "updatedAt"], {
      id, materialTypeId: id, categoryId: id, version: materialExpectedVersion, revisionNumber: materialExpectedVersion,
      status: { type: "string", enum: ["draft", "active", "retired"] }, fields: materialFields, mappings: { type: "array", items: { type: "object" } }, updatedAt: dateTime
    }) }
  }),
  MaterialSpecificationValues: strictObject(["definitionId", "values"], {
    definitionId: id, values: { type: "object", additionalProperties: materialSpecificationValue }
  }),
  MaterialConsumptionRule: strictObject(["workUomId", "unitsPerWorkUnit", "materialUnit"], {
    workUomId: id, unitsPerWorkUnit: materialDecimal, materialUnit: { type: "string" }
  }),
  MaterialConsumptionUpdate: strictObject(["expectedVersion", "consumption"], {
    expectedVersion: materialExpectedVersion, consumption: { anyOf: [ref("MaterialConsumptionRule"), { type: "null" }] }
  }),
  MaterialPackQuantity: strictObject(["quantity", "unit"], { quantity: materialDecimal, unit: { type: "string" } }),
  MaterialWorkbookValues: { ...strictObject([], {
    ...Object.fromEntries(Object.entries(workbookFields).map(([field, property]) => [field, { anyOf: [property, { type: "null" }] }])),
    ...workbookLabelFields
  }), not: { required: ["packQuantityAmount", "packQuantity"] } },
  MaterialWorkbookSpecification: strictObject(["specification", "value"], {
    specification: { type: "string", minLength: 1, maxLength: 200 }, value: materialSpecificationValue,
    unit: { type: "string" }, brand: { type: "string" }, productCode: { type: "string" }
  }),
  MaterialWorkbookSpecificationRow: strictObject(["row", "specification", "value"], {
    source: { type: "string", enum: ["material_column"], description: "For main-sheet technical columns only. Row must equal the parent material row; specification must be a supported technical column key. Brand and Product Code selectors are not permitted." },
    row: { type: "integer", minimum: 2, maximum: 5001 },
    specification: { type: "string", minLength: 1, maxLength: 200 }, value: materialSpecificationValue,
    unit: { type: "string" }, brand: { type: "string" }, productCode: { type: "string" }
  }),
  MaterialWorkbookSpecificationReference: strictObject(["materialType", "key", "label", "scope", "format", "required"], {
    materialCategory: { type: "string" }, materialType: { type: "string" }, version: materialExpectedVersion,
    group: { type: "string" }, key: { type: "string" }, label: { type: "string" },
    scope: { type: "string", enum: ["material", "brand"] }, format: { type: "string" }, unit: { type: "string" },
    allowedValues: { type: "array", items: { type: "string" } }, required: { type: "boolean" }
  }),
  MaterialWorkbookRow: strictObject(["row", "operation", "values"], {
    row: { type: "integer", minimum: 6, maximum: 105 }, operation: { type: "string", enum: ["add", "update"] }, id,
    values: ref("MaterialWorkbookValues"),
    specificationRows: { type: "array", maxItems: 5000, items: ref("MaterialWorkbookSpecificationRow") }
  }),
  MaterialCatalogueRow: strictObject(["row", "operation", "values", "mainBasket", "subBasket", "mainLine"], {
    row: { type: "integer", minimum: 6, maximum: 105 }, operation: { type: "string", enum: ["add", "update"] },
    id, values: ref("MaterialWorkbookValues"), ...cataloguePath, revisionId: id, expectedVersion: materialExpectedVersion,
    specificationRows: { type: "array", maxItems: 5000, items: ref("MaterialWorkbookSpecificationRow") }
  }),
  MaterialCatalogueCommand: strictObject(["rows"], { rows: catalogueRows }),
  MaterialCatalogueApply: strictObject(["rows", "previewToken", "idempotencyKey"], {
    rows: catalogueRows, previewToken: { type: "string" }, idempotencyKey: id
  }),
  MaterialCatalogueExport: strictObject(["lines"], {
    hierarchy: { type: "array", items: strictObject(["mainBasketId", "mainBasket", "subBasketId", "subBasket", "mainLineId", "mainLine", "revisionId", "expectedVersion"], {
      ...cataloguePath, mainBasketId: id, subBasketId: id, mainLineId: id, revisionId: id, expectedVersion: materialExpectedVersion
    }) },
    specificationReferences: { type: "array", items: ref("MaterialWorkbookSpecificationReference") },
    lines: { type: "array", items: strictObject(["mainBasket", "subBasket", "mainLine", "revisionId", "expectedVersion", "items"], {
      ...cataloguePath, revisionId: id, expectedVersion: materialExpectedVersion,
      items: { type: "array", items: strictObject(["id"], { id, ...workbookFields, ...workbookLabelFields,
      specifications: { type: "array", items: ref("MaterialWorkbookSpecification") }
    }) }
    }) }
  }),
  MaterialWorkbookCommand: strictObject(["revisionId", "expectedVersion", "rows"], {
    revisionId: id, expectedVersion: materialExpectedVersion, rows: workbookRows
  }),
  MaterialWorkbookApply: strictObject(["revisionId", "expectedVersion", "rows", "previewToken", "idempotencyKey"], {
    revisionId: id, expectedVersion: materialExpectedVersion, rows: workbookRows, previewToken: { type: "string" }, idempotencyKey: id
  }),
  MaterialWorkbookExport: strictObject(["revisionId", "expectedVersion", "items"], {
    revisionId: id, expectedVersion: materialExpectedVersion,
    specificationReferences: { type: "array", items: ref("MaterialWorkbookSpecificationReference") },
    items: { type: "array", items: strictObject(["id"], { id, ...workbookFields, ...workbookLabelFields,
      specifications: { type: "array", items: ref("MaterialWorkbookSpecification") }
    }) }
  }),
  MaterialWorkbookPreview: strictObject(["issues", "previewToken"], {
    newMasters: { type: "array", items: strictObject(["kind", "name"], {
      kind: { type: "string", enum: ["material_category", "material_type", "brand", "material_name", "unit"] },
      name: { type: "string" }, categoryName: { type: "string" }, materialTypeName: { type: "string" },
      purposes: { type: "array", items: { type: "string", enum: ["material", "pack"] } }
    }) },
    issues: { type: "array", items: strictObject(["row", "message"], {
      row: { type: "integer", nullable: true }, message: { type: "string" }, column: { type: "string" },
      sheet: { type: "string", enum: ["Material Configuration", "Material Specifications", "Specification Master", "Instructions & Reference"] },
      materialRow: { type: "integer", minimum: 6, maximum: 105 }
    }) },
    rows: { type: "array", items: strictObject(["row", "operation"], {
      row: { type: "integer" }, operation: { type: "string", enum: ["add", "update", "ignore"] }, id, description: { type: "string" }, brandName: { type: "string" }
    }) }, previewToken: { type: "string", nullable: true }
  }),
  MaterialWorkbookApplyResult: strictObject(["appliedCount"], { appliedCount: { type: "integer", minimum: 1 } }),
  MaterialWorkbookHistory: strictObject(["items"], { items: { type: "array", items:
    strictObject(["batchId", "appliedCount", "appliedAt"], { batchId: id, appliedCount: { type: "integer" }, appliedAt: dateTime })
  } }),
  ProcurementMaterialFields: strictObject([], procurementMaterialFields),
  ProcurementMaterialItem: strictObject(["id"], { id, ...procurementMaterialFields }),
  ProcurementMaterialRevision: strictObject(["id", "revisionNumber", "status", "category", "material", "materialItems"], {
    workUomId: { anyOf: [id, { type: "null" }] }, workUomLabel: { type: "string", nullable: true },
    id, revisionNumber: { type: "integer" }, status: { type: "string", enum: ["draft", "active"] },
    category: { type: "string", enum: ["work", "material"] },
    material: { anyOf: [ref("ProcurementMaterialFields"), { type: "null" }] },
    materialItems: { type: "array", items: ref("ProcurementMaterialItem") }
  }),
  ProcurementMaterialDetail: strictObject(["mainLineId", "name", "basketId", "subBasketId", "version", "activeRevision", "draftRevision"], {
    mainLineId: id, name: { type: "string" }, basketId: id, subBasketId: { anyOf: [id, { type: "null" }] },
    materialEngineEnabled: { type: "boolean" },
    version: { type: "integer" }, activeRevision: { anyOf: [ref("ProcurementMaterialRevision"), { type: "null" }] },
    draftRevision: { anyOf: [ref("ProcurementMaterialRevision"), { type: "null" }] }
  }),
  ProcurementMaterialUpdateRequest: { ...strictObject(["expectedVersion", "category"], {
    expectedVersion: { type: "integer", minimum: 1, maximum: Number.MAX_SAFE_INTEGER },
    category: { type: "string", const: "material", description: "Editor marker. The stored configuration category is preserved." },
    itemChange: { oneOf: [
      strictObject(["operation", "id", "value"], { operation: { type: "string", const: "add" }, id, variantOfId: id,
        value: strictObject(["description", "brandId", "packSize", "minimumOrderQuantity", "materialTypeId"], procurementWriteFields) }),
      strictObject(["operation", "id", "value"], { operation: { type: "string", const: "update" }, id,
        value: strictObject(["description", "brandId", "packSize", "minimumOrderQuantity", "materialTypeId"], procurementWriteFields) }),
      strictObject(["operation", "id"], { operation: { type: "string", const: "remove" }, id })
    ] },
    brandSelection: strictObject(["materialTypeId", "brandIds"], {
      editedItemId: id, materialId: id, materialTypeId: id, brandIds: { type: "array", items: id, uniqueItems: true, maxItems: 100 },
      newItemDetails: strictObject(["description", "packSize", "minimumOrderQuantity"], procurementBrandDetails),
      editedItemDetails: strictObject(["description", "packSize", "minimumOrderQuantity"], procurementBrandDetails),
      brandItemDetails: { type: "object", additionalProperties: strictObject(["description", "packSize", "minimumOrderQuantity"], procurementBrandDetails) }
    })
  }), oneOf: [{ required: ["itemChange"] }, { required: ["brandSelection"] }] },
  KnowledgeMaterialConfiguration: strictObject([], materialConfigurationProperties),
  KnowledgeMaterialItem: strictObject(["id"], { id, ...materialConfigurationProperties }),
  KnowledgeMaterialWriteFields: strictObject([], materialWriteFields),
  KnowledgeMaterialItemValue: strictObject(["description", "brandId", "packSize", "minimumOrderQuantity", "materialTypeId"], materialWriteFields),
  KnowledgeMaterialItemChange: { oneOf: [
    strictObject(["operation", "id", "value"], { operation: { type: "string", const: "add" }, id, variantOfId: id, value: ref("KnowledgeMaterialItemValue") }),
    strictObject(["operation", "id", "value"], { operation: { type: "string", const: "update" }, id, value: ref("KnowledgeMaterialItemValue") }),
    strictObject(["operation", "id"], { operation: { type: "string", enum: ["remove"] }, id })
  ] },
  KnowledgeMaterialBrandSelection: strictObject(["materialTypeId", "brandIds"], {
    editedItemId: id, materialId: id, materialTypeId: id, brandIds: { type: "array", items: id, uniqueItems: true, maxItems: 100 },
    newItemDetails: strictObject(["description", "packSize", "minimumOrderQuantity"],
      Object.fromEntries(Object.entries(materialWriteFields).filter(([key]) => key !== "brandId" && key !== "materialTypeId"))),
    editedItemDetails: strictObject(["description", "packSize", "minimumOrderQuantity"],
      Object.fromEntries(Object.entries(materialWriteFields).filter(([key]) => key !== "brandId" && key !== "materialTypeId"))),
    brandItemDetails: { type: "object", additionalProperties: strictObject(["description", "packSize", "minimumOrderQuantity"],
      Object.fromEntries(Object.entries(materialWriteFields).filter(([key]) => key !== "brandId" && key !== "materialTypeId"))) }
  }),
  KnowledgeMaterialUpdateRequest: { ...strictObject(["expectedVersion", "category"], {
    expectedVersion: { type: "integer", minimum: 1, maximum: Number.MAX_SAFE_INTEGER },
    category: { type: "string", enum: ["work", "material"] }, material: ref("KnowledgeMaterialWriteFields"),
    itemChange: ref("KnowledgeMaterialItemChange"), brandSelection: ref("KnowledgeMaterialBrandSelection")
  }), allOf: [["material", "itemChange"], ["material", "brandSelection"], ["itemChange", "brandSelection"]].map(required => ({ not: { required } })),
    description: "Use brandSelection only when category is material. New brands require newItemDetails. Retained edited items can use editedItemDetails." },
  KnowledgeMaterialOptionCreateRequest: strictObject(["kind", "name"], {
    kind: { type: "string", enum: ["brand", "material_type", "pack_size", "material_category"] }, name: { type: "string", minLength: 1, maxLength: 200 }
  }),
  KnowledgeMaterialOption: strictObject(["id", "kind", "name"], {
    id: { type: "string" }, kind: { type: "string", enum: ["brand", "material_type", "pack_size", "material_category"] }, name: { type: "string" }
  }),
  KnowledgeMaterialOptionList: strictObject(["items"], { items: { type: "array", items: ref("KnowledgeMaterialOption") } }),
  ...marginDecisionSchemas(),
  KnowledgeSectionKey: {
    type: "string",
    enum: [...AI_ESTIMATOR_KNOWLEDGE_SECTION_KEYS]
  },
  KnowledgeQualityControlOptionCreateRequest: {
    ...strictObject(["kind", "name"], {
      kind: { type: "string", enum: [...AI_ESTIMATOR_KNOWLEDGE_QUALITY_CONTROL_OPTION_KINDS] },
      name: {
        type: "string",
        minLength: 1,
        maxLength: AI_ESTIMATOR_KNOWLEDGE_QUALITY_CONTROL_OPTION_NAME_MAX_LENGTH,
        description: "Trimmed display name. Internal whitespace is collapsed and uniqueness is case-insensitive within the selected kind."
      }
    }),
    description: "Super Admin-only append. A normalized duplicate returns 409 QUALITY_CONTROL_OPTION_EXISTS with existingOptionName and, for a custom match, existingOptionId. Built-in labels are reserved within their kind. Values cannot be renamed, archived, reordered, or deleted in this API."
  },
  KnowledgeQualityControlOption: {
    ...strictObject(
      ["id", "kind", "name", "version", ...Object.keys(actorMetadata)],
      {
        id: { type: "string", pattern: "^qco_[0-9a-f]{24}$" },
        kind: { type: "string", enum: [...AI_ESTIMATOR_KNOWLEDGE_QUALITY_CONTROL_OPTION_KINDS] },
        name: {
          type: "string",
          minLength: 1,
          maxLength: AI_ESTIMATOR_KNOWLEDGE_QUALITY_CONTROL_OPTION_NAME_MAX_LENGTH
        },
        version: { type: "integer", enum: [1] },
        ...actorMetadata
      }
    ),
    description: "Append-only custom value. Built-in Frequency and Performed by values are intentionally not stored in this collection."
  },
  KnowledgeQualityControlOptionList: strictObject(["items"], {
    items: {
      type: "array",
      items: ref("KnowledgeQualityControlOption"),
      description: "Custom values sorted by normalized display name and stable ID."
    }
  }),
  KnowledgeSpecificationBrandPrefill: {
    oneOf: [
      strictObject(["status", "names"], {
        status: { type: "string", enum: ["ready"] },
        names: { type: "array", maxItems: 200, uniqueItems: true, items: { type: "string", minLength: 1, maxLength: 240 } }
      }),
      strictObject(["status", "reason"], {
        status: { type: "string", enum: ["unavailable"] },
        reason: { type: "string", enum: ["invalid_source", "too_many_brands"] }
      })
    ]
  },
  KnowledgeSpecificationItemName: strictObject(["name"], {
    name: { type: "string", minLength: 1, maxLength: 240 },
    brandPrefill: ref("KnowledgeSpecificationBrandPrefill")
  }),
  KnowledgeSpecificationItemNameList: strictObject(["items", "pagination", "exactMatch", "similarItems"], {
    items: { type: "array", maxItems: 100, items: ref("KnowledgeSpecificationItemName") },
    pagination: ref("Pagination"),
    exactMatch: { allOf: [ref("KnowledgeSpecificationItemName")], nullable: true },
    similarItems: { type: "array", maxItems: 5, items: ref("KnowledgeSpecificationItemName") }
  }),
  KnowledgeArchiveRequest: strictObject(["expectedVersion", "reason"], {
    expectedVersion: version,
    reason: { type: "string", minLength: 1, maxLength: 1_000 }
  }),
  KnowledgePermanentDeleteBasketRequest: strictObject(
    ["expectedVersion", "confirmationName", "reason"],
    {
      expectedVersion: version,
      confirmationName: { type: "string", minLength: 1, maxLength: 240 },
      reason: { type: "string", minLength: 1, maxLength: 1_000 }
    }
  ),
  KnowledgeExpectedVersionRequest: strictObject(["expectedVersion"], {
    expectedVersion: version,
    reason: { type: "string", minLength: 1, maxLength: 1_000 }
  }),
  KnowledgeBasketCreateRequest: strictObject(["name"], {
    name: masterProperties.name,
    description,
    displayOrder: createDisplayOrder,
    status: { type: "string", enum: ["active", "inactive"] }
  }),
  KnowledgeBasketUpdateRequest: strictObject(["expectedVersion"], {
    expectedVersion: version,
    name: masterProperties.name,
    description,
    displayOrder: editableDisplayOrder,
    status: { type: "string", enum: ["active", "inactive"] }
  }),
  KnowledgeBasketQualityUpdateRequest: strictObject(["expectedVersion", "parameters"], {
    expectedVersion: version,
    parameters: { type: "array", maxItems: 200, items: ref("KnowledgeQualityParameter"), description: "Full replacement, including an intentional empty list. Every saved row requires severity, a built-in or existing correct-kind custom Performed by value, and a built-in or existing correct-kind custom Frequency. Built-in Once per project retains fixed_count/1/project; custom values use qco_<24 lowercase hex> references. Number rows also require an inclusive minimum, maximum, and unit. Combined payload limit 256 KiB. Validated before any writes." }
  }),
  KnowledgeBasketQuality: strictObject(["basketId", "basketName", "basketStatus", "version", "revisionId", "revisionNumber", "contentDigest", "parameters", "updatedAt"], {
    basketId: id, basketName: masterProperties.name, basketStatus: { type: "string", enum: [...AI_ESTIMATOR_KNOWLEDGE_MASTER_STATUSES] },
    version, revisionId: { ...id, nullable: true }, revisionNumber: { type: "integer", minimum: 0 },
    contentDigest: { type: "string", pattern: "^[a-f0-9]{64}$", nullable: true },
    parameters: { type: "array", maxItems: 200, items: ref("KnowledgeQualityParameter") }, updatedAt: nullableDateTime
  }),
  KnowledgeQualityParameter: strictObject(["id", "type", "label"], {
    id, type: { type: "string", enum: [...AI_ESTIMATOR_KNOWLEDGE_QUALITY_PARAMETER_TYPES] },
    label: masterProperties.name, unit: { ...masterProperties.name, nullable: true }, category: { ...masterProperties.name, nullable: true },
    allowedValues: { type: "array", items: { type: "string", maxLength: 240 }, maxItems: 200 },
    minimum: { type: "string", nullable: true, description: "Canonical nonnegative decimal string. Required on a shared-checklist save when type=number; the pass range is inclusive." },
    maximum: { type: "string", nullable: true, description: "Canonical nonnegative decimal string. Required on a shared-checklist save when type=number, and must be greater than or equal to minimum." },
    defaultValue: { description: "Value compatible with the parameter type, or null." },
    required: { type: "boolean", description: "Compatibility field. Current quality parameters are always required; shared saves and effective reads normalize this to true." },
    active: { type: "boolean", description: "Compatibility field. Every listed quality parameter is active; shared saves and effective reads normalize this to true." },
    instructions: description, acceptanceCriteria: description, stage: { ...masterProperties.name, nullable: true },
    checkMethod: { type: "string", nullable: true, enum: ["visual", "measurement", "functional_test", "document_review", null] },
    severity: { type: "string", nullable: true, enum: ["critical", "major", "minor", null], description: "Required for new shared-checklist revisions. Nullable only for compatibility reads of immutable legacy revisions." },
    responsibleRole: { ...masterProperties.name, nullable: true, description: "New shared-checklist revisions require one of site, pm, procurement, or vendor, or an existing performer option reference matching ^qco_[0-9a-f]{24}$. Other strings remain readable only in immutable legacy revisions." }, failureAction: description,
    sampling: { ...strictObject(["method", "unit"], {
      method: { type: "string", enum: ["all", "percentage", "fixed_count"] }, unit: masterProperties.name,
      value: { type: "number", nullable: true, description: "Percentage >0 and <=100; fixed count integer 1..1,000,000; absent/null for all. Runtime validation is authoritative." }
    }), nullable: true, description: "New shared-checklist revisions require one canonical frequency: all/unit, all/room, all/zone, all/batch, fixed_count with value 1 and unit project, or all with an existing frequency option reference matching ^qco_[0-9a-f]{24}$. Other structurally valid sampling remains readable only in immutable legacy revisions." },
    evidence: { ...strictObject(["photos", "documents", "video"], {
      photos: { type: "boolean" }, documents: { type: "boolean" }, video: { type: "boolean" },
      minPhotosPerSample: { type: "integer", minimum: 1, maximum: 100, nullable: true, description: "Required when photos=true, otherwise absent or null." },
      instructions: description
    }), nullable: true }
  }),
  KnowledgeQualityContext: strictObject(["parameters"], {
    parameters: { type: "array", maxItems: 200, items: ref("KnowledgeQualityParameter") },
    source: strictObject(["kind", "basketId", "revisionId", "revisionNumber", "contentDigest"], {
      kind: { type: "string", enum: ["main_basket"] }, basketId: id, revisionId: id,
      revisionNumber: { type: "integer", minimum: 1 }, contentDigest: { type: "string", pattern: "^[a-f0-9]{64}$" }
    })
  }),
  KnowledgeApplySubBasketMarginsRequest: strictObject(["mode", "versionToken"], {
    mode: { type: "string", enum: ["pmc", "sub_vendor", "in_house"] }, versionToken: { type: "string", pattern: "^[a-f0-9]{64}$" },
    targetMainLineId: { ...id, description: "Apply margins only to this current main line in the Sub-Basket. Omit to retain bulk mismatch application." }
  }),
  KnowledgeSubBasketMarginRange: strictObject(["key", "minimumBps", "maximumBps"], {
    component: strictObject(["basketId", "subBasketId"], { basketId: id, subBasketId: { ...id, nullable: true }, name: { type: "string" } }),
    key: { type: "string", enum: ["margin", "labor", "material"] },
    minimumBps: { type: "integer", minimum: 0, nullable: true }, maximumBps: { type: "integer", minimum: 0, nullable: true }
  }),
  KnowledgeSubBasketMarginMismatch: strictObject(["mainLineId", "mainLineName", "ranges", "blockedReason"], {
    mainLineId: id, mainLineName: { type: "string" }, ranges: { type: "array", items: ref("KnowledgeSubBasketMarginRange") },
    blockedReason: { type: "string", nullable: true }
  }),
  KnowledgeSubBasketMarginState: strictObject(["ranges", "mismatchCount", "mismatches", "canApply", "unavailableReason"], {
    ranges: { type: "array", items: ref("KnowledgeSubBasketMarginRange") }, mismatchCount: { type: "integer", minimum: 0, nullable: true },
    mismatches: { type: "array", items: ref("KnowledgeSubBasketMarginMismatch") }, canApply: { type: "boolean" },
    unavailableReason: { type: "string", nullable: true }
  }),
  KnowledgeDefaultModeCalculation: strictObject(["scope", "baseRatePaise", "lowQuantityLimit", "impactBps"], {
    scope: { type: "string", enum: ["pmc", "sub_vendor", "in_house", "in_house_labor", "in_house_material"] },
    component: strictObject(["id", "basketId", "subBasketId"], { id, basketId: id, subBasketId: { ...id, nullable: true }, name: { type: "string" } }),
    baseRatePaise: { type: "integer", minimum: 0, maximum: Number.MAX_SAFE_INTEGER, nullable: true },
    lowQuantityLimit: { type: "string", maxLength: 64, nullable: true },
    impactBps: { type: "integer", minimum: 0, maximum: Number.MAX_SAFE_INTEGER - 10_000, nullable: true, description: "The saved impact only; absent settings remain null." }
  }),
  KnowledgeSubBasketSourceConfiguration: strictObject(["revisionId", "revisionStatus", "itemVersion", "revisionVersion", "sectionVersion", "uom", "modes"], {
    revisionId: id, revisionStatus: { type: "string", enum: ["draft", "active"] }, itemVersion: version, revisionVersion: version, sectionVersion: version,
    uom: { ...strictObject(["id", "code", "name", "decimalScale"], { id, code: { type: "string" }, name: { type: "string" }, decimalScale: { type: "integer", minimum: 0, maximum: 3 } }), nullable: true },
    modes: strictObject(["pmc", "sub_vendor", "in_house"], Object.fromEntries(["pmc", "sub_vendor", "in_house"].map((mode) => [mode,
      strictObject(["calculations"], { calculations: { type: "array", items: ref("KnowledgeDefaultModeCalculation") } })])))
  }),
  KnowledgeSubBasketMarginSummary: strictObject(["basketId", "subBasketId", "source", "totalMainLines", "versionToken", "modes"], {
    ownedMargins: { type: "boolean" }, defaults: { type: "array", items: ref("KnowledgeMarginDefault") },
    exceptions: { type: "array", items: ref("KnowledgeMarginCandidate") },
    basketId: id, subBasketId: id,
    source: { ...strictObject(["mainLineId", "mainLineName"], { mainLineId: id, mainLineName: { type: "string" } }), nullable: true },
    sourceConfiguration: nullableRef("KnowledgeSubBasketSourceConfiguration"),
    totalMainLines: { type: "integer", minimum: 0 }, versionToken: { type: "string", pattern: "^[a-f0-9]{64}$" },
    modes: strictObject(["pmc", "sub_vendor", "in_house"], {
      pmc: ref("KnowledgeSubBasketMarginState"), sub_vendor: ref("KnowledgeSubBasketMarginState"), in_house: ref("KnowledgeSubBasketMarginState")
    })
  }),
  KnowledgeApplySubBasketMarginsResult: strictObject(["updatedMainLineIds", "summary"], {
    updatedMainLineIds: { type: "array", items: id }, summary: ref("KnowledgeSubBasketMarginSummary")
  }),
  KnowledgeSubBasketCreateRequest: strictObject(["name"], { name: masterProperties.name }),
  KnowledgeSubBasketUpdateRequest: strictObject(["expectedVersion", "name"], {
    expectedVersion: version,
    name: masterProperties.name,
    managementContext: { type: "string", enum: ["configuration"], description: "Configuration permits rename without changing child lifecycle. Omit to retain draft-only group validation." }
  }),
  KnowledgeSubBasketDeletionImpact: strictObject(["basketId", "subBasketId", "subBasketName", "version", "mainLineCount", "referenceCount", "vendorReferenceCount", "impactToken"], {
    basketId: id, subBasketId: id, subBasketName: masterProperties.name, version,
    mainLineCount: { type: "integer", minimum: 0 },
    referenceCount: { type: "integer", minimum: 0 },
    vendorReferenceCount: { type: "integer", minimum: 0, description: "Retained vendor profiles that prevent permanent deletion." },
    impactToken: { type: "string", pattern: "^[a-f0-9]{64}$", description: "Identity/version fingerprint of the confirmed impact; not an authorization credential." }
  }),
  KnowledgePermanentDeleteSubBasketRequest: strictObject(["expectedVersion", "confirmationName", "reason", "impactToken"], {
    expectedVersion: version,
    confirmationName: { type: "string", minLength: 1, maxLength: 240 },
    reason: { type: "string", minLength: 1, maxLength: 1_000 },
    impactToken: { type: "string", pattern: "^[a-f0-9]{64}$" },
    draftOnly: { type: "boolean", enum: [true], description: "Inline recommendation removal requires every direct child to remain Draft. Omit for existing Configuration deletion behavior." }
  }),
  KnowledgePermanentDeleteSubBasketResult: strictObject(["basketId", "subBasketId", "deleted", "deletedAt", "deletedMainLineIds", "deletedReferenceCount"], {
    basketId: id, subBasketId: id, deleted: { type: "boolean", enum: [true] },
    deletedAt: { type: "string", format: "date-time" },
    deletedMainLineIds: { type: "array", items: id },
    deletedReferenceCount: { type: "integer", minimum: 0 }
  }),
  KnowledgeDraftSubBasketGuard: strictObject(["subBasketId", "expectedVersion"], {
    subBasketId: id,
    expectedVersion: version
  }),
  KnowledgeDraftItemGuard: strictObject(["basketId", "subBasketId"], {
    basketId: id,
    subBasketId: { type: "string", nullable: true, enum: [null], description: "Confirms that this Draft item is directly under its Main Basket." }
  }),
  KnowledgeMainLineCreateRequest: { ...strictObject(["name"], {
    itemType: { type: "string", enum: ["main_line", "temporary"], description: "Temporary items expose only Overview, Mode and Quality Parameters." },
    subBasketId: id,
    subBasketName: { ...masterProperties.name, description: "Resolved or created under the selected Main Basket. Mutually exclusive with subBasketId." },
    name: masterProperties.name,
    description,
    displayOrder: createDisplayOrder
  }), not: { required: ["subBasketId", "subBasketName"] } },
  KnowledgeMainLineUpdateRequest: { ...strictObject(["expectedVersion"], {
    estimationVisibility: { type: "string", enum: ["internal", "external"], description: "Whole Main Line client selection visibility; temporary items must remain internal." },
    expectedVersion: version,
    name: masterProperties.name,
    description,
    displayOrder: editableDisplayOrder,
    draftSubBasketGuard: ref("KnowledgeDraftSubBasketGuard"),
    draftItemGuard: ref("KnowledgeDraftItemGuard")
  }), not: { required: ["draftSubBasketGuard", "draftItemGuard"] },
  anyOf: [{ required: ["name"] }, { required: ["description"] }, { required: ["displayOrder"] }, { required: ["estimationVisibility"] }] },
  KnowledgeMainLineDeleteRequest: { ...strictObject(["expectedVersion", "reason"], {
    expectedVersion: version,
    reason: { type: "string", minLength: 1, maxLength: 1_000 },
    draftSubBasketGuard: ref("KnowledgeDraftSubBasketGuard"),
    draftItemGuard: ref("KnowledgeDraftItemGuard")
  }), not: { required: ["draftSubBasketGuard", "draftItemGuard"] } },
  KnowledgeRevisionCreateRequest: strictObject(["expectedVersion"], {
    expectedVersion: version,
    reason: { type: "string", minLength: 1, maxLength: 1_000 }
  }),
  KnowledgeActivationRequest: strictObject(["expectedVersion"], {
    expectedVersion: version,
    reason: { type: "string", minLength: 1, maxLength: 1_000 }
  }),
  KnowledgeDuplicateRequest: strictObject(["expectedVersion"], {
    expectedVersion: version,
    reason: { type: "string", minLength: 1, maxLength: 1_000 },
    name: masterProperties.name
  }),
  KnowledgeMasterCreateRequest: strictObject(["code", "name"], masterCreateRequestProperties),
  KnowledgeSurfaceCreateRequest: strictObject(["name"], {
    ...masterCreateRequestProperties
  }),
  KnowledgeUomCreateRequest: strictObject(["name", "decimalScale"], {
    ...masterCreateRequestProperties,
    ...unitMetadata,
    decimalScale: { type: "integer", minimum: 0, maximum: 3 }
  }),
  KnowledgeTaxVersionRequest: strictObject(
    ["rateBps", "treatment", "applicability", "effectiveFrom"],
    {
      rateBps: { type: "integer", minimum: 0, maximum: 100_000 },
      treatment: { type: "string", enum: [...AI_ESTIMATOR_KNOWLEDGE_TAX_TREATMENTS] },
      applicability: { type: "string", minLength: 1, maxLength: 240 },
      effectiveFrom: dateTime,
      effectiveTo: nullableDateTime,
      status: { type: "string", enum: [...AI_ESTIMATOR_KNOWLEDGE_VERSION_STATUSES], default: "draft" }
    }
  ),
  KnowledgeTaxVersionUpdateRequest: strictObject(
    ["rateBps", "treatment", "applicability", "effectiveFrom"],
    {
      rateBps: { type: "integer", minimum: 0, maximum: 100_000 },
      treatment: { type: "string", enum: [...AI_ESTIMATOR_KNOWLEDGE_TAX_TREATMENTS] },
      applicability: { type: "string", minLength: 1, maxLength: 240 },
      effectiveFrom: dateTime,
      effectiveTo: nullableDateTime,
      status: { type: "string", enum: [...AI_ESTIMATOR_KNOWLEDGE_VERSION_STATUSES], default: "draft" },
      rolloverFromVersionId: id
    }
  ),
  KnowledgeTaxCreateRequest: strictObject(["code", "name"], {
    ...masterCreateRequestProperties,
    taxVersion: ref("KnowledgeTaxVersionRequest")
  }),
  KnowledgeMasterUpdateRequest: strictObject(["expectedVersion"], {
    expectedVersion: version,
    ...masterUpdateRequestProperties,
    status: { type: "string", enum: ["active", "inactive"] }
  }),
  KnowledgeSurfaceUpdateRequest: strictObject(["expectedVersion"], {
    expectedVersion: version,
    ...masterUpdateRequestProperties,
    status: { type: "string", enum: ["active", "inactive"] }
  }),
  KnowledgeUomUpdateRequest: strictObject(["expectedVersion"], {
    expectedVersion: version,
    ...masterUpdateRequestProperties,
    status: { type: "string", enum: ["active", "inactive"] },
    ...unitMetadata,
    decimalScale: { type: "integer", minimum: 0, maximum: 3 }
  }),
  KnowledgeTaxUpdateRequest: strictObject(["expectedVersion"], {
    expectedVersion: version,
    ...masterUpdateRequestProperties,
    status: { type: "string", enum: ["active", "inactive"] },
    taxVersion: ref("KnowledgeTaxVersionUpdateRequest")
  }),
  KnowledgeTierDescriptionInitializationRequest: strictObject(
    ["expectedVersion", "expectedAggregateVersion"],
    { expectedVersion: version, expectedAggregateVersion: version }
  ),
  KnowledgeTierDescriptionInitializationResult: strictObject(
    ["mainLineId", "revisionId", "version", "aggregateVersion", "sourceTier", "copiedTiers"],
    { mainLineId: id, revisionId: id, version, aggregateVersion: version,
      sourceTier: { type: "string", enum: [...KNOWLEDGE_MODE_TIERS, null], nullable: true },
      copiedTiers: { type: "array", uniqueItems: true, maxItems: 2, items: { type: "string", enum: [...KNOWLEDGE_MODE_TIERS] } }
    }
  ),
  KnowledgeSectionUpdateRequest: strictObject(
    ["expectedVersion", "payload"],
    {
      expectedVersion: version,
      expectedAggregateVersion: version,
      modeTier: { type: "string", enum: [...KNOWLEDGE_MODE_CONFIGURATION_SCOPES], default: "signature", description: "Save only this Configuration scope. The server retains all other scopes. Default, Premium and Functional start empty." },
      applicability: sectionApplicability,
      marginEdits: { type: "array", uniqueItems: true, items: ref("KnowledgeMarginEditField"),
        description: "Explicitly edited percentage controls on a tier Mode save. An empty list means no margin control was edited. The server checks persisted before and after values." },
      payload: ref("KnowledgeSectionPayload")
    }
  ),
  KnowledgeDescriptiveSpecification: {
    ...strictObject(
      ["id", "name"],
      {
        id,
        name: { type: "string", minLength: 1, maxLength: 240 },
        description,
        brandId: specificationBrandId,
        brandIds: specificationBrandIds
      }
    ),
    not: { required: ["brandId", "brandIds"] },
    example: {
      id: "specification-plywood",
      name: "Plywood",
      brandId: "brand-century-green",
      description: "18 mm BWP-grade plywood for the cabinet carcass."
    }
  },
  KnowledgeLegacySpecification: {
    deprecated: true,
    description: "Deprecated schema name for a descriptive Specification row.",
    allOf: [ref("KnowledgeDescriptiveSpecification")]
  },
  KnowledgeCanonicalSpecification: {
    deprecated: true,
    description: "Compatibility-only schema for typed Specification rows already stored in a revision. New typed rows and typed-field changes are rejected.",
    not: { required: ["brandId", "brandIds"] },
    oneOf: [
      ...(["text", "textarea"] as const).map((type) => strictObject(
        ["id", "name", "type", "options", "value"],
        {
          id,
          name: { type: "string", minLength: 1, maxLength: 240 },
          description,
          brandId: specificationBrandId,
          brandIds: specificationBrandIds,
          type: { type: "string", enum: [type] },
          options: { type: "array", maxItems: 0, items: { type: "string" } },
          value: { type: "string", maxLength: 4_000, nullable: true }
        }
      )),
      strictObject(
        ["id", "name", "type", "options", "value"],
        {
          id,
          name: { type: "string", minLength: 1, maxLength: 240 },
          description,
          brandId: specificationBrandId,
          brandIds: specificationBrandIds,
          type: { type: "string", enum: ["number"] },
          options: { type: "array", maxItems: 0, items: { type: "string" } },
          value: {
            type: "string",
            maxLength: 64,
            pattern: "^(0|[1-9][0-9]*)(\\.[0-9]{1,6})?$",
            nullable: true
          }
        }
      ),
      ...(["radio", "dropdown"] as const).map((type) => strictObject(
        ["id", "name", "type", "options", "value"],
        {
          id,
          name: { type: "string", minLength: 1, maxLength: 240 },
          description,
          brandId: specificationBrandId,
          brandIds: specificationBrandIds,
          type: { type: "string", enum: [type] },
          options: {
            type: "array",
            minItems: 1,
            maxItems: AI_ESTIMATOR_KNOWLEDGE_MAX_SPECIFICATION_FIELD_OPTIONS,
            uniqueItems: true,
            description: "Non-empty options must also be unique after normalized, case-insensitive comparison.",
            items: { type: "string", minLength: 1, maxLength: 240 }
          },
          value: {
            type: "string",
            maxLength: 240,
            nullable: true,
            description: "Null or one of the configured options."
          }
        }
      )),
      strictObject(
        ["id", "name", "type", "options", "value"],
        {
          id,
          name: { type: "string", minLength: 1, maxLength: 240 },
          description,
          brandId: specificationBrandId,
          brandIds: specificationBrandIds,
          type: { type: "string", enum: ["checkbox"] },
          options: { type: "array", maxItems: 0, items: { type: "string" } },
          value: { type: "boolean" }
        }
      )
    ],
    "x-lisno-field-types": [...AI_ESTIMATOR_KNOWLEDGE_SPECIFICATION_FIELD_TYPES],
    example: {
      id: "specification-finish",
      name: "Finish",
      brandId: "brand-century-green",
      description: "Choose the approved finish.",
      type: "dropdown",
      options: ["Matte", "Gloss"],
      value: "Matte"
    }
  },
  KnowledgeSpecification: {
    description: "An Item/part row with optional stable local Brand associations, or an unchanged stored typed row retained for compatibility. brandId and brandIds are mutually exclusive; every selected ID must resolve exactly once in this Pricing payload's brands array.",
    oneOf: [
      ref("KnowledgeDescriptiveSpecification"),
      ref("KnowledgeCanonicalSpecification")
    ]
  },
  KnowledgeBrand: {
    ...strictObject(
      ["id", "name"],
      {
        id: pricingBrandId,
        name: { type: "string", minLength: 1, maxLength: 240 },
        description
      }
    ),
    description: "A Brand local to one Pricing payload. It is distinct from reusable procurement Vendor masters.",
    example: {
      id: "brand-century-green",
      name: "Century Green"
    }
  },
  KnowledgeSpecificationBrandIdentity: strictObject(
    ["id", "name"],
    {
      id: pricingBrandId,
      name: { type: "string", minLength: 1, maxLength: 240 }
    }
  ),
  KnowledgeSpecificationContext: {
    ...strictObject(
      ["id", "name"],
      {
        id,
        name: { type: "string", minLength: 1, maxLength: 240 },
        description,
        brandId: specificationBrandId,
        brand: ref("KnowledgeSpecificationBrandIdentity"),
        brandIds: { ...specificationBrandIds, minItems: 2 },
        brands: {
          type: "array",
          minItems: 2,
          maxItems: AI_ESTIMATOR_KNOWLEDGE_MAX_ARRAY_ITEMS,
          items: ref("KnowledgeSpecificationBrandIdentity")
        }
      }
    ),
    oneOf: [
      { not: { anyOf: ["brandId", "brand", "brandIds", "brands"].map((field) => ({ required: [field] })) } },
      { required: ["brandId", "brand"], not: { anyOf: [{ required: ["brandIds"] }, { required: ["brands"] }] } },
      { required: ["brandIds", "brands"], not: { anyOf: [{ required: ["brandId"] }, { required: ["brand"] }] } }
    ],
    description: "Public Item/part context. A single selection exposes brandId/brand. Multiple selections expose the complete ordered brandIds/brands lists with only public ID/name identities and no singular alias.",
    example: {
      id: "specification-plywood",
      name: "Plywood",
      brandIds: ["brand-century-green", "brand-greenply"],
      brands: [
        { id: "brand-century-green", name: "Century Green" },
        { id: "brand-greenply", name: "Greenply" }
      ]
    }
  },
  KnowledgePricingContext: {
    type: "object",
    additionalProperties: false,
    properties: {
      specifications: {
        type: "array",
        maxItems: AI_ESTIMATOR_KNOWLEDGE_MAX_SPECIFICATION_FIELDS,
        items: ref("KnowledgeSpecificationContext")
      },
      brands: {
        type: "array",
        maxItems: AI_ESTIMATOR_KNOWLEDGE_MAX_ARRAY_ITEMS,
        items: ref("KnowledgeBrand")
      },
      technicalDescription: description,
      qualityLevel: { type: "string", minLength: 1, maxLength: 240, nullable: true }
    },
    description: "Public Pricing context. Private Vendor notes and immutable price records are excluded."
  },
  KnowledgeBudgetSetCommand: {
    ...strictObject(
      [
        "operation", "vendorId", "uomId", "inputAmountPaise",
        "effectiveFrom", "effectiveTo"
      ],
      {
        operation: { type: "string", enum: ["set_budget"] },
        sourcePriceVersionId: {
          ...id,
          nullable: true,
          description: "Opaque current same-revision price-version reference. Omit or send null for a new Budget; send it only to update a retained Budget."
        },
        vendorId: id,
        uomId: id,
        inputAmountPaise: {
          type: "integer",
          minimum: 0,
          maximum: Number.MAX_SAFE_INTEGER,
          description: "Unit Budget before GST in integer paise. Base, tax, and total amounts are derived by the server."
        },
        effectiveFrom: { type: "string", format: "date-time" },
        effectiveTo: { type: "string", format: "date-time", nullable: true }
      }
    ),
    description: "Preferred business-only Budgeting command. Identity, scope, immutable versioning, fixed GST rule/version/treatment, status, calculated amounts, and audit are server-owned. Client-supplied Tax fields are rejected."
  },
  KnowledgePriceEntryAppendCommand: {
    ...strictObject(
      [
        "operation", "priceEntryId", "vendorId", "uomId", "specificationId",
        "modeId", "taxRuleId", "taxVersionId", "inputAmountPaise", "treatment",
        "effectiveFrom", "effectiveTo", "status"
      ],
      {
        operation: { type: "string", enum: ["append"] },
        priceEntryId: id,
        vendorId: id,
        uomId: id,
        specificationId: {
          type: "string",
          nullable: true,
          enum: [null],
          description: "Must be null. Descriptive Specifications are not a price dimension."
        },
        modeId: { ...id, nullable: true },
        taxRuleId: id,
        taxVersionId: id,
        inputAmountPaise: {
          type: "integer",
          minimum: 0,
          maximum: Number.MAX_SAFE_INTEGER,
          description: "Price input in integer paise."
        },
        treatment: { type: "string", enum: [...AI_ESTIMATOR_KNOWLEDGE_TAX_TREATMENTS] },
        effectiveFrom: { type: "string", format: "date-time" },
        effectiveTo: { type: "string", format: "date-time", nullable: true },
        status: { type: "string", enum: [...AI_ESTIMATOR_KNOWLEDGE_VERSION_STATUSES] }
      }
    ),
    deprecated: true,
    description: "Compatibility-only technical command for older clients. New clients should use set_budget. Appends are restricted to the canonical fixed GST policy."
  },
  KnowledgePriceEntryReferenceCommand: strictObject(
    ["operation", "priceEntryId", "priceVersionId"],
    {
      operation: { type: "string", enum: ["reference"] },
      priceEntryId: id,
      priceVersionId: {
        ...id,
        description: "Same-revision immutable price version; historical versions may retain a non-null Specification ID."
      }
    }
  ),
  KnowledgePriceEntryCommand: {
    oneOf: [
      ref("KnowledgeBudgetSetCommand"),
      ref("KnowledgePriceEntryAppendCommand"),
      ref("KnowledgePriceEntryReferenceCommand")
    ]
  },
  KnowledgeModeNonChoiceField: strictObject(
    ["id", "type", "label", "options"],
    {
      id,
      type: { type: "string", enum: ["text", "textarea", "number", "checkbox"] },
      label: { type: "string", minLength: 1, maxLength: 240 },
      options: {
        type: "array",
        maxItems: 0,
        items: { type: "string", minLength: 1, maxLength: 240 }
      }
    }
  ),
  KnowledgeModeChoiceField: strictObject(
    ["id", "type", "label", "options"],
    {
      id,
      type: { type: "string", enum: ["radio", "dropdown"] },
      label: { type: "string", minLength: 1, maxLength: 240 },
      options: {
        type: "array",
        minItems: 1,
        maxItems: AI_ESTIMATOR_KNOWLEDGE_MAX_MODE_FIELD_OPTIONS,
        uniqueItems: true,
        items: {
          type: "string",
          minLength: 1,
          maxLength: 240,
          pattern: "^\\S(?:[\\s\\S]*\\S)?$"
        },
        description: "Trimmed options are required. Runtime validation also rejects normalized duplicate options."
      }
    }
  ),
  KnowledgeModeField: {
    description: "Definition-only Mode field. Choice and non-choice option constraints are type-specific.",
    oneOf: [
      ref("KnowledgeModeNonChoiceField"),
      ref("KnowledgeModeChoiceField")
    ]
  },
  KnowledgeValuedNonChoiceModeField: {
    ...strictObject(
      ["id", "type", "label", "options", "value"],
      {
        id,
        type: { type: "string", enum: ["text", "textarea", "number", "checkbox"] },
        label: { type: "string", minLength: 1, maxLength: 240 },
        options: {
          type: "array",
          maxItems: 0,
          items: { type: "string", minLength: 1, maxLength: 240 }
        },
        value: {
          oneOf: [
            { type: "string", maxLength: 4_000, nullable: true },
            { type: "boolean" }
          ],
          description: "Configured answer for this component. Absent or null means the component is unanswered."
        }
      }
    ),
    description: "Non-choice Mode field carrying its configured answer."
  },
  KnowledgeValuedChoiceModeField: {
    ...strictObject(
      ["id", "type", "label", "options", "value"],
      {
        id,
        type: { type: "string", enum: ["radio", "dropdown"] },
        label: { type: "string", minLength: 1, maxLength: 240 },
        options: {
          type: "array",
          minItems: 1,
          maxItems: AI_ESTIMATOR_KNOWLEDGE_MAX_MODE_FIELD_OPTIONS,
          uniqueItems: true,
          items: {
            type: "string",
            minLength: 1,
            maxLength: 240,
            pattern: "^\\S(?:[\\s\\S]*\\S)?$"
          },
          description: "Trimmed options are required. Runtime validation also rejects normalized duplicate options."
        },
        value: {
          oneOf: [
            { type: "string", maxLength: 4_000, nullable: true },
            { type: "boolean" }
          ],
          description: "Configured answer for this component. Absent or null means the component is unanswered."
        }
      }
    ),
    description: "Choice Mode field carrying its configured answer, drawn from its own options."
  },
  KnowledgeValuedModeField: {
    description: "Mode field carrying the configured answer alongside its definition.",
    oneOf: [
      ref("KnowledgeValuedNonChoiceModeField"),
      ref("KnowledgeValuedChoiceModeField")
    ]
  },
  KnowledgeModeFieldInput: {
    description: "Mode field written either without an answer or with its configured value.",
    oneOf: [
      ref("KnowledgeModeField"),
      ref("KnowledgeValuedModeField")
    ]
  },
  KnowledgeModeScopeItem: strictObject(
    ["id", "name", "selected"],
    {
      id,
      name: shortText,
      selected: { type: "boolean" }
    }
  ),
  KnowledgeModeConfiguration: {
    description: "Canonical PMC or source-scoped Execution definition template. PMC and In-house may own independent Inclusion/Exclusion lists; Sub-Vendor, unscoped Execution and Mode-ID compatibility variants may not.",
    oneOf: [
      strictObject(
        ["id", "modeKind", "fields"],
        {
          id,
          modeKind: {
            type: "string",
            enum: ["pmc"],
            description: "Canonical direct PMC component template."
          },
          fields: {
            type: "array",
            maxItems: AI_ESTIMATOR_KNOWLEDGE_MAX_MODE_FIELDS,
            items: ref("KnowledgeModeFieldInput")
          },
          inclusions: { type: "array", maxItems: AI_ESTIMATOR_KNOWLEDGE_MAX_ARRAY_ITEMS, items: ref("KnowledgeModeScopeItem") },
          exclusions: { type: "array", maxItems: AI_ESTIMATOR_KNOWLEDGE_MAX_ARRAY_ITEMS, items: ref("KnowledgeModeScopeItem") }
        }
      ),
      strictObject(
        ["id", "modeKind", "executionSource", "fields"],
        {
          id,
          modeKind: {
            type: "string",
            enum: ["execution"]
          },
          executionSource: {
            type: "string",
            enum: ["sub_vendor"],
            description: "Sub-Vendor source identity for a canonical Execution component template."
          },
          fields: {
            type: "array",
            maxItems: AI_ESTIMATOR_KNOWLEDGE_MAX_MODE_FIELDS,
            items: ref("KnowledgeModeFieldInput")
          }
        }
      ),
      strictObject(
        ["id", "modeKind", "executionSource", "fields"],
        {
          id,
          modeKind: {
            type: "string",
            enum: ["execution"]
          },
          executionSource: {
            type: "string",
            enum: ["in_house"],
            description: "In-house source identity. Its Inclusion/Exclusion lists are independent from PMC."
          },
          fields: {
            type: "array",
            maxItems: AI_ESTIMATOR_KNOWLEDGE_MAX_MODE_FIELDS,
            items: ref("KnowledgeModeFieldInput")
          },
          inclusions: { type: "array", maxItems: AI_ESTIMATOR_KNOWLEDGE_MAX_ARRAY_ITEMS, items: ref("KnowledgeModeScopeItem") },
          exclusions: { type: "array", maxItems: AI_ESTIMATOR_KNOWLEDGE_MAX_ARRAY_ITEMS, items: ref("KnowledgeModeScopeItem") }
        }
      ),
      {
        ...strictObject(
          ["id", "modeKind", "fields"],
          {
            id,
            modeKind: { type: "string", enum: ["execution"] },
            fields: {
              type: "array",
              maxItems: AI_ESTIMATOR_KNOWLEDGE_MAX_MODE_FIELDS,
              items: ref("KnowledgeModeFieldInput")
            }
          }
        ),
        deprecated: true,
        description: "Compatibility-only unscoped Execution configuration. It may remain unchanged or be explicitly assigned to an empty source."
      },
      {
        ...strictObject(
          ["id", "modeId", "fields"],
          {
            id,
            modeId: {
              ...id,
              deprecated: true,
              description: "Legacy reusable Mode reference retained for compatibility."
            },
            fields: {
              type: "array",
              maxItems: AI_ESTIMATOR_KNOWLEDGE_MAX_MODE_FIELDS,
              items: ref("KnowledgeModeFieldInput")
            }
          }
        ),
        deprecated: true,
        description: "Compatibility-only reusable-Mode configuration. New writes use canonical modeKind identities."
      }
    ]
  },
  KnowledgeQuantitySlab: strictObject(
    ["id", "minimumQuantity", "maximumQuantity", "adjustmentBps"],
    {
      id,
      minimumQuantity: decimal,
      maximumQuantity: { ...decimal, nullable: true },
      adjustmentBps: { type: "integer", minimum: 0, maximum: 10_000 }
    }
  ),
  KnowledgeSlabRate: {
    ...strictObject(
      ["id", "specificationId", "uomId", "quantity", "unitRatePaise"],
      {
        id,
        specificationId: id,
        uomId: id,
        quantity: {
          ...decimal,
          description: "Positive canonical quantity. Fractional digits cannot exceed the selected UOM decimalScale."
        },
        unitRatePaise: {
          type: "integer",
          minimum: 0,
          maximum: Number.MAX_SAFE_INTEGER,
          description: "Per-unit slab rate in integer paise."
        }
      }
    ),
    description: "Configured priced slab inputs. Estimated cost is derived as Quantity × Unit rate and is neither accepted nor stored."
  },
  KnowledgeSectionPayload: {
    anyOf: AI_ESTIMATOR_KNOWLEDGE_SECTION_KEYS.map((sectionKey) => ({
      type: "object",
      additionalProperties: false,
      description: `${sectionKey} section payload. Nested rule rows are validated by the authoritative route schema.`,
      properties: sectionPayloadProperties(sectionKey)
    }))
  },
  KnowledgeModeCalculationSettings: {
    ...strictObject(["baseRatePaise", "lowQuantityLimit", "minimumMarkupBps", "startingMarkupBps"], {
      baseRatePaise: { type: "integer", minimum: 0, maximum: Number.MAX_SAFE_INTEGER },
      lowQuantityLimit: decimal,
      impactBps: { type: "integer", minimum: 0, maximum: Number.MAX_SAFE_INTEGER - 10_000, default: 1_000,
        description: "Low-quantity Impact in basis points. Defaults to 10% when omitted; 0 disables the uplift." },
      minimumMarkupBps: { type: "integer", minimum: 0, maximum: Number.MAX_SAFE_INTEGER - 10_000 },
      startingMarkupBps: { type: "integer", minimum: 0, maximum: Number.MAX_SAFE_INTEGER - 10_000 }
    }),
    description: "Stored settings for one Mode calculation. minimumMarkupBps and startingMarkupBps are legacy transport names retained for compatibility. In-house preview interprets them as gross margins; PMC and Sub-Vendor simulators use their separate margin fields. UOM, test quantity, and derived amounts are not stored here."
  },
  KnowledgeInHouseModeCalculationSettings: {
    ...strictObject(["baseRatePaise", "lowQuantityLimit", "minimumMarkupBps", "startingMarkupBps"], {
      baseRatePaise: { type: "integer", minimum: 0, maximum: Number.MAX_SAFE_INTEGER },
      lowQuantityLimit: decimal,
      impactBps: { type: "integer", minimum: 0, maximum: Number.MAX_SAFE_INTEGER - 10_000, default: 1_000,
        description: "Low-quantity Impact in basis points. It applies when quantity is at or below the limit; 0 disables the uplift." },
      minimumMarkupBps: { type: "integer", minimum: 0, maximum: 9_999,
        description: "Legacy transport name for the In-house minimum gross margin." },
      startingMarkupBps: { type: "integer", minimum: 0, maximum: 9_999,
        description: "Legacy transport name for the In-house starting gross margin; it must be at least the minimum." }
    }),
    description: "In-house simulator settings. Selling price is adjusted cost divided by one minus the selected gross margin. Impact applies at or below the low-quantity limit."
  },
  KnowledgeInHouseComponent: strictObject(["id", "basketId", "subBasketId", "inclusions", "exclusions", "labor", "material"], {
    id: { ...id, maxLength: 128 }, basketId: { ...id, maxLength: 128 }, subBasketId: { ...id, maxLength: 128, nullable: true, description: "Null is reserved for legacy-in-house in the owning Main Basket." },
    inclusions: { type: "array", items: strictObject(["id", "name", "selected"], { id, name: shortText, selected: { type: "boolean" } }) },
    exclusions: { type: "array", items: strictObject(["id", "name", "selected"], { id, name: shortText, selected: { type: "boolean" } }) },
    labor: nullableRef("KnowledgeInHouseModeCalculationSettings"), material: nullableRef("KnowledgeInHouseModeCalculationSettings")
  }),
  KnowledgeModeCalculationsWithComponents: strictObject(["pmc", "sub_vendor"], {
    pmc: nullableRef("KnowledgeModeCalculationSettings"), sub_vendor: nullableRef("KnowledgeModeCalculationSettings"),
    in_house: {}, in_house_labor: {}, in_house_material: {}
  }),
  KnowledgeModeCalculations: {
    oneOf: [
      strictObject(["pmc", "sub_vendor", "in_house_labor", "in_house_material"], {
        pmc: nullableRef("KnowledgeModeCalculationSettings"),
        sub_vendor: nullableRef("KnowledgeModeCalculationSettings"),
        in_house_labor: nullableRef("KnowledgeInHouseModeCalculationSettings"),
        in_house_material: nullableRef("KnowledgeInHouseModeCalculationSettings"),
        in_house: { ...nullableRef("KnowledgeInHouseModeCalculationSettings"), deprecated: true,
          description: "Preserved legacy In-house snapshot. Split costs do not inherit subsequent edits." }
      }),
      { ...strictObject(["pmc", "sub_vendor", "in_house"], {
        pmc: nullableRef("KnowledgeModeCalculationSettings"),
        sub_vendor: nullableRef("KnowledgeModeCalculationSettings"),
        in_house: nullableRef("KnowledgeInHouseModeCalculationSettings")
      }), deprecated: true }
    ],
    description: "Independent PMC, Sub-Vendor, In-house Labor cost, and In-house Material cost settings. Null means unconfigured. Older maps without split costs remain accepted; their In-house values seed both costs once on the next calculation edit. Maps never inherit from the root legacy modeCalculation."
  },
  KnowledgeModeCalculationPreview: strictObject(["revisedUnitRatePaise", "revisedAmountPaise", "floorPricePaise", "maximumDiscountBps", "discountBasis", "totalPaise", "appliedImpactBps"], {
    revisedUnitRatePaise: { type: "integer", minimum: 0, maximum: Number.MAX_SAFE_INTEGER },
    revisedAmountPaise: { type: "integer", minimum: 0, maximum: Number.MAX_SAFE_INTEGER },
    floorPricePaise: { type: "integer", minimum: 0, maximum: Number.MAX_SAFE_INTEGER,
      description: "Rounded selling price at the configured minimum gross margin." },
    maximumDiscountBps: { type: "integer", minimum: 0, maximum: 10_000,
      description: "Maximum selling-price discount derived with floor division from rounded selected and floor prices." },
    discountBasis: { type: "string", enum: ["selling_price"] },
    totalPaise: { type: "integer", minimum: 0, maximum: Number.MAX_SAFE_INTEGER },
    appliedImpactBps: { type: "integer", minimum: 0, maximum: Number.MAX_SAFE_INTEGER - 10_000 },
    discount: strictObject(["rateBps", "totalBeforeDiscountPaise", "amountPaise"], {
      rateBps: { type: "integer", minimum: 0, maximum: 10_000 },
      totalBeforeDiscountPaise: { type: "integer", minimum: 0, maximum: Number.MAX_SAFE_INTEGER },
      amountPaise: { type: "integer", minimum: 0, maximum: Number.MAX_SAFE_INTEGER }
    })
  }),
  KnowledgeInHouseCalculationSettings: strictObject(["labor", "material"], {
    labor: ref("KnowledgeInHouseModeCalculationSettings"), material: ref("KnowledgeInHouseModeCalculationSettings")
  }),
  KnowledgePmcCalculationSettings: {
    ...strictObject(["baseRatePaise", "lowQuantityLimit", "pmcMarginBps"], {
      baseRatePaise: { type: "integer", minimum: 0, maximum: Number.MAX_SAFE_INTEGER },
      lowQuantityLimit: decimal,
      impactBps: { type: "integer", minimum: 0, maximum: Number.MAX_SAFE_INTEGER - 10_000, default: 1_000 },
      pmcMarginBps: { type: "integer", minimum: 1_000, maximum: 2_000 }
    }),
    description: "PMC simulator settings. Base Rate, Low Quantity Limit and Impact come from the current PMC cost settings; pmcMarginBps carries one selected Min. or Max. value from advanced configuration. Configured Impact applies at or below the configured quantity limit; zero disables the charge, and omitted Impact defaults to 10%. Selling price = adjusted cost / (1 - PMC margin / 100); adjusted cost includes that charge. Starting and minimum Mode markups are not used."
  },
  KnowledgePmcCalculationPreview: {
    ...strictObject(["baseAmountPaise", "lowQuantityImpactAmountPaise", "revisedUnitRatePaise", "revisedAmountPaise", "totalPaise", "appliedImpactBps", "pmcMarginBps", "pmcMarginAmountPaise", "totalBeforeDiscountPaise", "finalVendorChargesPaise"], {
      baseAmountPaise: { type: "integer", minimum: 0, maximum: Number.MAX_SAFE_INTEGER },
      lowQuantityImpactAmountPaise: { type: "integer", minimum: 0, maximum: Number.MAX_SAFE_INTEGER },
      revisedUnitRatePaise: { type: "integer", minimum: 0, maximum: Number.MAX_SAFE_INTEGER },
      revisedAmountPaise: { type: "integer", minimum: 0, maximum: Number.MAX_SAFE_INTEGER },
      totalPaise: { type: "integer", minimum: 0, maximum: Number.MAX_SAFE_INTEGER },
      appliedImpactBps: { type: "integer", minimum: 0, maximum: Number.MAX_SAFE_INTEGER - 10_000 },
      pmcMarginBps: { type: "integer", minimum: 1_000, maximum: 2_000 },
      pmcMarginAmountPaise: { type: "integer", minimum: 0, maximum: Number.MAX_SAFE_INTEGER,
        description: "Rounded selling price before discount minus revisedAmountPaise; preserved separately when discount is applied." },
      totalBeforeDiscountPaise: { type: "integer", minimum: 0, maximum: Number.MAX_SAFE_INTEGER,
        description: "Selling price before discount: revisedAmountPaise * 10000 / (10000 - pmcMarginBps), rounded half-up to integer paise." },
      finalVendorChargesPaise: { type: "integer", minimum: 0, maximum: Number.MAX_SAFE_INTEGER,
        description: "Adjusted cost preserved in full when the custom discount reduces only the PMC charge." },
      discount: strictObject(["rateBps", "totalBeforeDiscountPaise", "amountPaise"], {
        rateBps: { type: "integer", minimum: 0, maximum: 10_000 },
        totalBeforeDiscountPaise: { type: "integer", minimum: 0, maximum: Number.MAX_SAFE_INTEGER },
        amountPaise: { type: "integer", minimum: 0, maximum: Number.MAX_SAFE_INTEGER }
      })
    }),
    description: "At or below the configured quantity limit, configured Impact revises the unit rate before quantity multiplication. The low-quantity charge is the difference between the rounded revised and base amounts. Selling price before discount is revisedAmountPaise * 10000 / (10000 - pmcMarginBps), rounded half-up to integer paise. PMC margin amount is that selling price minus revisedAmountPaise. A custom 0–100% discount applies only to the pre-discount PMC margin amount, rounded half-up to integer paise. finalVendorChargesPaise equals revisedAmountPaise, so the adjusted cost is never discounted. The final total equals adjusted cost plus PMC margin minus discount."
  },
  KnowledgeSubVendorCalculationSettings: {
    ...strictObject(["baseRatePaise", "lowQuantityLimit", "subVendorMarginBps"], {
      baseRatePaise: { type: "integer", minimum: 0, maximum: Number.MAX_SAFE_INTEGER },
      lowQuantityLimit: decimal,
      impactBps: { type: "integer", minimum: 0, maximum: Number.MAX_SAFE_INTEGER - 10_000, default: 1_000 },
      subVendorMarginBps: { type: "integer", minimum: 0, maximum: 9_500, multipleOf: 500 }
    }),
    description: "Sub-Vendor simulator settings. Base Rate, Low Quantity Limit and Impact come from the saved Sub-Vendor cost settings. subVendorMarginBps carries the selected Min. or Max. Lisno Margin from advanced.payload.subVendorMinimumMarginBps or advanced.payload.subVendorMarginBps; the preview uses one selected rate, from 0 to 9500 basis points in multiples of 500 (0% to 95%, in steps of 5%). Configured Impact applies at or below the configured quantity limit; zero disables the charge, and omitted Impact defaults to 10%. Selling price = adjusted cost / (1 - Lisno margin / 100); adjusted cost includes that charge. Starting and minimum Mode markups are not used."
  },
  KnowledgeSubVendorCalculationPreview: {
    ...strictObject(["baseAmountPaise", "lowQuantityImpactAmountPaise", "revisedUnitRatePaise", "revisedAmountPaise", "totalPaise", "appliedImpactBps", "subVendorMarginBps", "subVendorMarginAmountPaise", "totalBeforeDiscountPaise", "finalVendorChargesPaise"], {
      baseAmountPaise: { type: "integer", minimum: 0, maximum: Number.MAX_SAFE_INTEGER },
      lowQuantityImpactAmountPaise: { type: "integer", minimum: 0, maximum: Number.MAX_SAFE_INTEGER },
      revisedUnitRatePaise: { type: "integer", minimum: 0, maximum: Number.MAX_SAFE_INTEGER },
      revisedAmountPaise: { type: "integer", minimum: 0, maximum: Number.MAX_SAFE_INTEGER },
      totalPaise: { type: "integer", minimum: 0, maximum: Number.MAX_SAFE_INTEGER },
      appliedImpactBps: { type: "integer", minimum: 0, maximum: Number.MAX_SAFE_INTEGER - 10_000 },
      subVendorMarginBps: { type: "integer", minimum: 0, maximum: 9_500, multipleOf: 500 },
      subVendorMarginAmountPaise: { type: "integer", minimum: 0, maximum: Number.MAX_SAFE_INTEGER,
        description: "Rounded selling price before discount minus revisedAmountPaise; preserved separately when discount is applied." },
      totalBeforeDiscountPaise: { type: "integer", minimum: 0, maximum: Number.MAX_SAFE_INTEGER,
        description: "Selling price before discount: revisedAmountPaise * 10000 / (10000 - subVendorMarginBps), rounded half-up to integer paise." },
      finalVendorChargesPaise: { type: "integer", minimum: -Number.MAX_SAFE_INTEGER, maximum: Number.MAX_SAFE_INTEGER },
      discount: strictObject(["rateBps", "totalBeforeDiscountPaise", "amountPaise"], {
        rateBps: { type: "integer", minimum: 0, maximum: 10_000 },
        totalBeforeDiscountPaise: { type: "integer", minimum: 0, maximum: Number.MAX_SAFE_INTEGER },
        amountPaise: { type: "integer", minimum: 0, maximum: Number.MAX_SAFE_INTEGER }
      })
    }),
    description: "At or below the configured quantity limit, configured Impact revises the unit rate before quantity multiplication. The low-quantity charge is the difference between the rounded revised and base amounts. Selling price before discount is revisedAmountPaise * 10000 / (10000 - subVendorMarginBps), rounded half-up to integer paise. Lisno margin amount is that selling price minus revisedAmountPaise. A custom 0–100% discount applies to the selling price before discount without a margin-based cap. Final vendor charges are the signed balance excluding the separately reported Lisno margin; this balance can be negative, and its sum with Lisno margin equals the non-negative totalPaise. subVendorMarginBps and subVendorMarginAmountPaise retain their transport names."
  },
  KnowledgeInHouseCalculationPreview: {
    ...strictObject(["labor", "material", "totalPaise"], {
      labor: ref("KnowledgeModeCalculationPreview"), material: ref("KnowledgeModeCalculationPreview"),
      totalPaise: { type: "integer", minimum: 0, maximum: Number.MAX_SAFE_INTEGER }
    }),
    description: "Sum of independently rounded Labor and Material final amounts. Each component applies its own Impact, true gross margin, selling-price discount, and minimum-margin floor. Both use the same test quantity and selected margin basis."
  },
  KnowledgePreviewRequest: strictObject(["quantityScale"], {
    priceVersionId: { ...id, nullable: true },
    taxVersionId: { ...id, nullable: true },
    unitRatePaise: { type: "integer", minimum: 0, maximum: Number.MAX_SAFE_INTEGER, nullable: true },
    quantityAdjustmentBps: { type: "integer", minimum: 0, maximum: 10_000, nullable: true },
    quantity: { ...decimal, nullable: true, description: "Required and non-null when modeCalculation, inHouseCalculation, pmcCalculation or subVendorCalculation is supplied." },
    quantityScale: { type: "integer", minimum: 0, maximum: 18 },
    wastageBps: { type: "integer", minimum: 0, nullable: true },
    taxRateBps: { type: "integer", minimum: 0, nullable: true },
    taxTreatment: { type: "string", enum: [...AI_ESTIMATOR_KNOWLEDGE_TAX_TREATMENTS], nullable: true },
    startMarginBps: { type: "integer", minimum: 0, maximum: 9_999, nullable: true },
    bottomMarginBps: { type: "integer", minimum: 0, maximum: 9_999, nullable: true },
    pmcMarkupBps: { type: "integer", minimum: 0, nullable: true },
    duration: { allOf: [ref("KnowledgeDurationPreviewRequest")], nullable: true },
    modeCalculation: ref("KnowledgeInHouseModeCalculationSettings"),
    inHouseCalculation: { ...ref("KnowledgeInHouseCalculationSettings"), description: "Combined simulator settings. Cannot be supplied together with modeCalculation, pmcCalculation or subVendorCalculation." },
    pmcCalculation: { ...ref("KnowledgePmcCalculationSettings"), description: "PMC simulator settings. Cannot be combined with modeCalculation, inHouseCalculation, subVendorCalculation or modeCalculationMarkupBasis." },
    subVendorCalculation: { ...ref("KnowledgeSubVendorCalculationSettings"), description: "Sub-Vendor simulator settings. Cannot be combined with modeCalculation, inHouseCalculation, pmcCalculation or modeCalculationMarkupBasis." },
    modeCalculationMarkupBasis: {
      type: "string", enum: ["starting", "minimum"], default: "starting",
      description: "Legacy transport field for the simulator-only choice of starting or minimum In-house gross margin. Requires modeCalculation or inHouseCalculation and is never persisted."
    },
    modeCalculationDiscountBps: {
      type: "integer", minimum: 0, maximum: Number.MAX_SAFE_INTEGER - 10_000, default: 0,
      description: "Simulator-only discount. For generic/In-house preview, it is a percentage of the rounded selected selling price and cannot exceed the returned amount-aware cap (0 when using minimum); both In-house costs independently preserve their minimum-margin floors. For PMC, the 0–10000-bps rate discounts only the pre-discount PMC charge and preserves adjusted cost. For Sub-Vendor, the same rate continues to discount the rounded selling subtotal. Neither PMC nor Sub-Vendor has an In-house margin-floor cap. Never persisted."
    }
  }),
  KnowledgeDurationPreviewRequest: strictObject(["productivity", "productivityScale", "unit"], {
    productivity: decimal,
    productivityScale: { type: "integer", minimum: 0, maximum: 18 },
    unit: { type: "string", enum: [...AI_ESTIMATOR_KNOWLEDGE_DURATION_UNITS] },
    minimum: { ...decimal, nullable: true },
    maximum: { ...decimal, nullable: true }
  }),
  KnowledgeContextRequest: {
    ...strictObject(["mainBasketId", "mainLineId"], {
      mainBasketId: id,
      mainLineId: id,
      selectedInHouseComponentIds: { type: "array", maxItems: 50, uniqueItems: true, items: id },
      specificationId: {
        ...id,
        description: "Optional descriptive-guidance selector. It filters returned Specification guidance only and never changes price resolution."
      },
      quantity: decimal,
      uomId: id,
      surfaceId: id,
      modeId: {
        ...id,
        description: "Legacy or generic reusable Mode selector. Cannot be combined with modeKind."
      },
      modeKind: {
        type: "string",
        enum: [...AI_ESTIMATOR_KNOWLEDGE_MODE_KINDS],
        description: "Canonical Mode-tab selector. Cannot be combined with modeId."
      },
      executionSource: {
        type: "string",
        enum: [...AI_ESTIMATOR_KNOWLEDGE_EXECUTION_SOURCES],
        description: "Optional Execution definition group selector. Valid only when modeKind is execution."
      }
    }),
    allOf: [
      { not: { required: ["modeId", "modeKind"] } },
      {
        anyOf: [
          { not: { required: ["executionSource"] } },
          {
            required: ["modeKind"],
            properties: { modeKind: { enum: ["execution"] } }
          }
        ]
      }
    ]
  },
  KnowledgeSubBasket: strictObject(["id", "basketId", "name", "displayOrder", "version", ...Object.keys(actorMetadata)], { id, basketId: id, name: masterProperties.name, description: { type: "string", maxLength: 4000, nullable: true }, displayOrder, version, ...actorMetadata }),
  KnowledgeSubBasketPage: pageSchema("KnowledgeSubBasket"),
  KnowledgeBasket: strictObject(
    ["id", "name", "description", "displayOrder", "status", "version", ...Object.keys(actorMetadata)],
    {
      id,
      name: masterProperties.name,
      description,
      displayOrder,
      status: masterStatus,
      version,
      ...actorMetadata
    }
  ),
  KnowledgeBasketDeletionImpact: strictObject(
    [
      "basketId",
      "basketName",
      "version",
      "mainLineCount",
      "subBasketCount",
      "historicalReferenceCount",
      "vendorReferenceCount",
      "bootstrapOwned"
    ],
    {
      basketId: id,
      basketName: masterProperties.name,
      version,
      mainLineCount: { type: "integer", minimum: 0 },
      subBasketCount: { type: "integer", minimum: 0 },
      historicalReferenceCount: { type: "integer", minimum: 0 },
      vendorReferenceCount: { type: "integer", minimum: 0, description: "Retained vendor profiles that prevent permanent deletion." },
      bootstrapOwned: { type: "boolean" }
    }
  ),
  KnowledgePermanentDeleteBasketResult: strictObject(
    ["basketId", "deleted", "deletedAt"],
    {
      basketId: id,
      deleted: { type: "boolean", enum: [true] },
      deletedAt: dateTime
    }
  ),
  KnowledgeMainLineDeletionResult: strictObject(
    ["mainLineId", "deleted", "deletedAt"],
    {
      mainLineId: id,
      deleted: { type: "boolean", enum: [true] },
      deletedAt: dateTime
    }
  ),
  KnowledgeMaster: strictObject(masterRequiredProperties, masterProperties),
  KnowledgePriority: strictObject(masterRequiredProperties, priorityProperties),
  KnowledgeSurface: strictObject(masterRequiredProperties, surfaceProperties),
  KnowledgeUom: strictObject(Object.keys(masterProperties), masterProperties),
  KnowledgeBasketPage: pageSchema("KnowledgeBasket"),
  ProcurementMaterialBasketPage: strictObject(["items", "pagination", "materialWorkbookEnabled"], {
    items: { type: "array", items: ref("KnowledgeBasket") }, pagination: ref("Pagination"),
    materialWorkbookEnabled: { type: "boolean" }
  }),
  KnowledgeMasterPage: pageSchema("KnowledgeMaster"),
  KnowledgePriorityPage: pageSchema("KnowledgePriority"),
  KnowledgeSurfacePage: pageSchema("KnowledgeSurface"),
  KnowledgeMainLine: strictObject(
    ["estimationVisibility", "id", "basketId", "name", "description", "displayOrder", "status", "activeRevisionId", "draftRevisionId", "completionRequired", "version", ...Object.keys(actorMetadata)],
    {
      estimationVisibility: { type: "string", enum: ["internal", "external"], default: "internal" },
      id,
      basketId: id,
      itemType: { type: "string", enum: ["main_line", "temporary"] },
      completionRequired: { type: "boolean", description: "True for temporary catalog placeholders until a future explicit resolution workflow completes them." },
      subBasketId: { ...id, nullable: true },
      name: masterProperties.name,
      description,
      displayOrder,
      status: { type: "string", enum: [...AI_ESTIMATOR_KNOWLEDGE_ITEM_STATUSES] },
      activeRevisionId: { ...id, nullable: true },
      draftRevisionId: { ...id, nullable: true },
      version,
      ...actorMetadata
    }
  ),
  KnowledgeMainLinePage: pageSchema("KnowledgeMainLine"),
  KnowledgeCompletenessFinding: strictObject(["code", "sectionKey", "message", "blocking"], {
    code: { type: "string" },
    sectionKey: { type: "string", enum: [...AI_ESTIMATOR_KNOWLEDGE_SECTION_KEYS] },
    message: { type: "string" },
    blocking: { type: "boolean" }
  }),
  KnowledgeCompleteness: strictObject(["percentage", "sections", "blockers", "warnings"], {
    percentage: { type: "integer", minimum: 0, maximum: 100 },
    sections: {
      type: "array",
      items: strictObject(["sectionKey", "state", "findings"], {
        sectionKey: { type: "string", enum: [...AI_ESTIMATOR_KNOWLEDGE_SECTION_KEYS] },
        state: { type: "string", enum: [...AI_ESTIMATOR_KNOWLEDGE_COMPLETENESS_STATES] },
        findings: { type: "array", items: ref("KnowledgeCompletenessFinding") }
      })
    },
    blockers: { type: "array", items: ref("KnowledgeCompletenessFinding") },
    warnings: { type: "array", items: ref("KnowledgeCompletenessFinding") }
  }),
  KnowledgeTemporaryMainLineReference: strictObject(
    ["mainLineId", "mainLineName", "basketId", "basketName", "subBasketId", "subBasketName", "status", "revisionId", "revisionStatus", "rules"], {
      mainLineId: id, mainLineName: { type: "string" }, basketId: id, basketName: { type: "string" },
      subBasketId: { ...id, nullable: true }, subBasketName: { type: "string", nullable: true },
      status: { type: "string", enum: [...AI_ESTIMATOR_KNOWLEDGE_ITEM_STATUSES] }, revisionId: id,
      revisionStatus: { type: "string", enum: ["draft", "active"] },
      rules: { type: "array", items: strictObject(["id", "trigger", "action", "requirement", "reason", "active"], {
        id, trigger: { type: "string", enum: ["added", "removed"] }, action: { type: "string", enum: ["add", "remove"] },
        requirement: { type: "string", enum: ["must", "can"] },
        targetKind: { type: "string", enum: ["main_line", "sub_basket"], description: "Absent means a legacy Main-Line rule." },
        reason: { type: "string" }, active: { type: "boolean" }
      }) }
    }
  ),
  KnowledgeItemListItem: strictObject(
    ["estimationVisibility", "id", "basketId", "basketName", "mainLineId", "mainLineName", "description", "status", "activeRevisionId", "draftRevisionId", "revisionNumber", "uomId", "priorityId", "modeIds", "surfaceIds", "vendorIds", "completionRequired", "completeness", "allowedActions", "version", ...Object.keys(actorMetadata)],
    {
      estimationVisibility: { type: "string", enum: ["internal", "external"], default: "internal" },
      id,
      basketId: id,
      itemType: { type: "string", enum: ["main_line", "temporary"] },
      completionRequired: { type: "boolean", description: "True for temporary catalog placeholders until a future explicit resolution workflow completes them." },
      linkedMainLines: { type: "array", items: ref("KnowledgeTemporaryMainLineReference") },
      basketName: { type: "string" },
      subBasketId: { ...id, nullable: true },
      subBasketName: { type: "string", nullable: true },
      mainLineId: id,
      mainLineName: { type: "string" },
      description,
      status: { type: "string", enum: [...AI_ESTIMATOR_KNOWLEDGE_ITEM_STATUSES] },
      activeRevisionId: { ...id, nullable: true },
      draftRevisionId: { ...id, nullable: true },
      revisionNumber: { type: "integer", minimum: 1, nullable: true },
      uomId: { ...id, nullable: true },
      priorityId: { ...id, nullable: true },
      modeIds: { type: "array", items: id },
      surfaceIds: { type: "array", items: id },
      vendorIds: { type: "array", items: id },
      completeness: { allOf: [ref("KnowledgeCompleteness")], description: "Current display completeness includes the shared Main Basket checklist, if configured. Item revision snapshots remain unchanged." },
      allowedActions: { type: "array", items: { type: "string" } },
      version,
      ...actorMetadata
    }
  ),
  KnowledgeItemPage: pageSchema("KnowledgeItemListItem"),
  KnowledgeItemDetail: strictObject(
    ["estimationVisibility", "id", "basketId", "basketName", "mainLineId", "mainLineName", "description", "status", "activeRevisionId", "draftRevisionId", "revisionNumber", "uomId", "priorityId", "modeIds", "surfaceIds", "vendorIds", "completionRequired", "completeness", "allowedActions", "version", ...Object.keys(actorMetadata), "activeRevision", "draftRevision", "blockers", "warnings"],
    {
      estimationVisibility: { type: "string", enum: ["internal", "external"], default: "internal" },
      id,
      basketId: id,
      itemType: { type: "string", enum: ["main_line", "temporary"] },
      completionRequired: { type: "boolean", description: "True for temporary catalog placeholders until a future explicit resolution workflow completes them." },
      linkedMainLines: { type: "array", items: ref("KnowledgeTemporaryMainLineReference") },
      basketName: { type: "string" },
      subBasketId: { ...id, nullable: true },
      subBasketName: { type: "string", nullable: true },
      mainLineId: id,
      mainLineName: { type: "string" },
      description,
      status: { type: "string", enum: [...AI_ESTIMATOR_KNOWLEDGE_ITEM_STATUSES] },
      activeRevisionId: { ...id, nullable: true },
      draftRevisionId: { ...id, nullable: true },
      revisionNumber: { type: "integer", minimum: 1, nullable: true },
      uomId: { ...id, nullable: true },
      priorityId: { ...id, nullable: true },
      modeIds: { type: "array", items: id },
      surfaceIds: { type: "array", items: id },
      vendorIds: { type: "array", items: id },
      completeness: { allOf: [ref("KnowledgeCompleteness")], description: "Current display completeness includes the shared Main Basket checklist, if configured. Item revision snapshots remain unchanged." },
      allowedActions: { type: "array", items: { type: "string" } },
      version,
      ...actorMetadata,
      activeRevision: nullableRef("KnowledgeRevision"),
      draftRevision: nullableRef("KnowledgeRevision"),
      blockers: { type: "array", items: ref("KnowledgeCompletenessFinding") },
      warnings: { type: "array", items: ref("KnowledgeCompletenessFinding") }
    }
  ),
  KnowledgeRevision: strictObject(
    ["id", "mainLineId", "revisionNumber", "status", "sourceRevisionId", "contentDigest", "completeness", "activatedAt", "activatedById", "supersededAt", "supersededById", "version", ...Object.keys(actorMetadata)],
    {
      id,
      mainLineId: id,
      revisionNumber: { type: "integer", minimum: 1 },
      status: { type: "string", enum: [...AI_ESTIMATOR_KNOWLEDGE_REVISION_STATUSES] },
      sourceRevisionId: { ...id, nullable: true },
      contentDigest: { type: "string", pattern: "^[a-f0-9]{64}$", nullable: true },
      completeness: { allOf: [ref("KnowledgeCompleteness")], description: "Stored historical item revision completeness. Shared Basket edits never rewrite this snapshot." },
      category: { type: "string", enum: ["work", "material"] },
      material: nullableRef("KnowledgeMaterialConfiguration"),
      materialItems: { type: "array", maxItems: 100, items: ref("KnowledgeMaterialItem") },
      activatedAt: nullableDateTime,
      activatedById: { ...id, nullable: true },
      supersededAt: nullableDateTime,
      supersededById: { ...id, nullable: true },
      version,
      ...actorMetadata
    }
  ),
  KnowledgeRevisionList: { type: "array", items: ref("KnowledgeRevision") },
  KnowledgeRevisionPage: pageSchema("KnowledgeRevision"),
  KnowledgeSectionEnvelope: strictObject(
    ["id", "mainLineId", "revisionId", "sectionKey", "applicability", "payload", "version", ...Object.keys(actorMetadata)],
    {
      id,
      mainLineId: id,
      revisionId: id,
      sectionKey: { type: "string", enum: [...AI_ESTIMATOR_KNOWLEDGE_SECTION_KEYS] },
      applicability: sectionApplicability,
      modeTier: { type: "string", enum: [...KNOWLEDGE_MODE_CONFIGURATION_SCOPES] },
      payload: ref("KnowledgeSectionPayload"),
      referenceState: ref("KnowledgeSectionReferenceState"),
      version,
      ...actorMetadata
    }
  ),
  KnowledgeSectionMutationEnvelope: strictObject(
    ["id", "mainLineId", "revisionId", "sectionKey", "applicability", "payload", "version", "aggregateVersion", ...Object.keys(actorMetadata)],
    {
      id,
      mainLineId: id,
      revisionId: id,
      sectionKey: { type: "string", enum: [...AI_ESTIMATOR_KNOWLEDGE_SECTION_KEYS] },
      applicability: sectionApplicability,
      modeTier: { type: "string", enum: [...KNOWLEDGE_MODE_CONFIGURATION_SCOPES] },
      payload: ref("KnowledgeSectionPayload"),
      referenceState: ref("KnowledgeSectionReferenceState"),
      version,
      aggregateVersion: version,
      ...actorMetadata
    }
  ),
  KnowledgeSectionReferenceState: strictObject(
    ["specificationIds"],
    {
      specificationIds: {
        type: "array",
        uniqueItems: true,
        description: "Revision-wide Specification IDs referenced by immutable saved price versions or priced quantity slabs. Response-only removal guidance.",
        items: id
      }
    }
  ),
  KnowledgePreviewAmountComponent: amountComponent,
  KnowledgePreview: strictObject(
    ["formulaVersion", "effectivePriceVersionId", "taxVersionId", "effectiveUnitRatePaise", "adjustedUnitRate", "requiredQuantity", "procurementQuantity", "vendorPreTax", "vendorTax", "vendorTotal", "startMargin", "bottomMargin", "pmcMarkup", "duration"],
    {
      formulaVersion: { type: "string", enum: ["knowledge-preview-v1"] },
      effectivePriceVersionId: { ...id, nullable: true },
      taxVersionId: { ...id, nullable: true },
      effectiveUnitRatePaise: { type: "integer", minimum: 0, nullable: true },
      adjustedUnitRate: nullableRef("KnowledgePreviewAmountComponent"),
      requiredQuantity: { ...decimal, nullable: true },
      procurementQuantity: { ...decimal, nullable: true },
      vendorPreTax: nullableRef("KnowledgePreviewAmountComponent"),
      vendorTax: nullableRef("KnowledgePreviewAmountComponent"),
      vendorTotal: nullableRef("KnowledgePreviewAmountComponent"),
      startMargin: nullableRef("KnowledgePreviewAmountComponent"),
      bottomMargin: nullableRef("KnowledgePreviewAmountComponent"),
      pmcMarkup: nullableRef("KnowledgePreviewAmountComponent"),
      modeCalculation: ref("KnowledgeModeCalculationPreview"),
      inHouseCalculation: ref("KnowledgeInHouseCalculationPreview"),
      pmcCalculation: ref("KnowledgePmcCalculationPreview"),
      subVendorCalculation: ref("KnowledgeSubVendorCalculationPreview"),
      duration: {
        type: "object",
        nullable: true,
        additionalProperties: false,
        required: ["raw", "clamped", "unit"],
        properties: {
          raw: decimal,
          clamped: decimal,
          unit: { type: "string", enum: [...AI_ESTIMATOR_KNOWLEDGE_DURATION_UNITS] }
        }
      }
    }
  ),
  KnowledgeConfigurationContext: strictObject(
    ["formulaVersion", "moneyUnit", "percentageUnit", "selection", "uom", "shared", "state", "issues", "calculations"],
    {
      formulaVersion: { type: "string", enum: ["mode-margin-v2"],
        description: "Configuration formula contract. Version 2 identifies true gross-margin and selling-price-discount semantics for In-house scopes while retaining the established PMC/Sub-Vendor compatibility projection." },
      moneyUnit: { type: "string", enum: ["paise"] },
      percentageUnit: { type: "string", enum: ["basis_points"] },
      selection: strictObject(["modeKind", "executionSource"], {
        modeKind: { type: "string", enum: [...AI_ESTIMATOR_KNOWLEDGE_MODE_KINDS, null], nullable: true },
        executionSource: { type: "string", enum: [...AI_ESTIMATOR_KNOWLEDGE_EXECUTION_SOURCES, null], nullable: true }
      }),
      uom: { ...strictObject(["id", "name", "decimalScale"], {
        id, name: shortText, decimalScale: { type: "integer", minimum: 0, maximum: 3 }
      }), nullable: true },
      shared: strictObject(["paragraph", "scopeConfigurationId", "inclusions", "exclusions"], {
        paragraph: { type: "string", nullable: true, description: "Saved shared wording only; null uses the UI's generated description. Structured selected lists are authoritative for analysis." },
        scopeConfigurationId: { ...shortText, nullable: true },
        inclusions: { type: "array", items: strictObject(["id", "name"], { id: shortText, name: shortText }) },
        exclusions: { type: "array", items: strictObject(["id", "name"], { id: shortText, name: shortText }) }
      }),
      state: { type: "string", enum: ["ready", "selection_required", "not_configured", "invalid"] },
      issues: { type: "array", items: strictObject(["code", "scope"], {
        code: { type: "string" },
        scope: { type: "string", enum: ["pmc", "sub_vendor", "in_house_labor", "in_house_material", null], nullable: true }
      }) },
      inHouseComponents: { type: "array", maxItems: 50, items: strictObject(["id", "basketId", "subBasketId", "inclusions", "exclusions"], {
        id, basketId: id, subBasketId: { ...id, nullable: true },
        inclusions: { type: "array", items: strictObject(["id", "name"], { id, name: shortText }) },
        exclusions: { type: "array", items: strictObject(["id", "name"], { id, name: shortText }) }
      }) },
      calculations: { type: "array", maxItems: 100, items: strictObject(["scope", "source", "settings", "maximumDiscountBps"], {
        componentId: id, componentBasketId: id, componentSubBasketId: { ...id, nullable: true },
        scope: { type: "string", enum: ["pmc", "sub_vendor", "in_house_labor", "in_house_material"] },
        source: { type: "string", enum: ["scoped", "legacy_shared", "legacy_in_house", null], nullable: true },
        settings: { ...strictObject(["baseRatePaise", "lowQuantityLimit", "impactBps", "minimumMarkupBps", "startingMarkupBps"], {
          baseRatePaise: { type: "integer", minimum: 0 }, lowQuantityLimit: decimal,
          impactBps: { type: "integer", minimum: 0 }, minimumMarkupBps: { type: "integer", minimum: 0 }, startingMarkupBps: { type: "integer", minimum: 0 }
        }), nullable: true },
        maximumDiscountBps: { type: "integer", minimum: 0, nullable: true, description: "For In-house with valid quantity and UOM, the exact maximum selling-price discount from rounded prices. Null when that amount-aware cap cannot be derived. PMC/Sub-Vendor retain their legacy rate-difference projection." }
      }) }
    }
  ),
  KnowledgeContext: strictObject(["lineage", "availability", "sections", "preview", "configuration"], {
    lineage: strictObject(["mainLineId", "revisionId", "revisionNumber", "priceVersionId", "taxVersionId", "formulaVersion", "contentDigest", "evaluatedAt"], {
      mainLineId: id,
      revisionId: id,
      revisionNumber: { type: "integer", minimum: 1 },
      priceVersionId: { ...id, nullable: true },
      taxVersionId: { ...id, nullable: true },
      formulaVersion: { type: "string", enum: ["knowledge-preview-v1"] },
      contentDigest: { type: "string", pattern: "^[a-f0-9]{64}$" },
      evaluatedAt: dateTime,
      basketQualityRevisionId: id,
      basketQualityContentDigest: { type: "string", pattern: "^[a-f0-9]{64}$" }
    }),
    availability: {
      type: "array",
      items: strictObject(["sectionKey", "state", "reasonCode"], {
        sectionKey: { type: "string", enum: [...AI_ESTIMATOR_KNOWLEDGE_SECTION_KEYS] },
        state: { type: "string", enum: [...AI_ESTIMATOR_KNOWLEDGE_AVAILABILITY_STATES] },
        reasonCode: { type: "string", nullable: true }
      })
    },
    sections: {
      type: "object",
      additionalProperties: false,
      properties: Object.fromEntries(AI_ESTIMATOR_KNOWLEDGE_SECTION_KEYS.map((key) => [
        key,
        key === "quality"
          ? ref("KnowledgeQualityContext")
          : key === "pricing"
            ? ref("KnowledgePricingContext")
            : {}
      ]))
    },
    preview: { ...nullableRef("KnowledgePreview"), description: "Legacy price-version preview only. For independent Mode cost settings use configuration; do not combine these pricing systems." },
    configuration: ref("KnowledgeConfigurationContext")
  })
};

function marginDecisionSchemas(): Record<string, OpenApiObject> {
  const array = (schema: string) => ({ type: "array", items: ref(schema) });
  const text = { type: "string" };
  const count = { type: "integer", minimum: 0 };
  const token = { type: "string", pattern: "^[a-f0-9]{64}$" };
  const location = { basketId: id, subBasketId: id };
  const line = { mainLineId: id, mainLineName: text };
  const scope = {
    tier: { type: "string", enum: [...KNOWLEDGE_MODE_TIERS] },
    mode: { type: "string", enum: ["pmc", "sub_vendor", "in_house"] },
    component: strictObject(["basketId", "subBasketId"], { basketId: id, subBasketId: { ...id, nullable: true } })
  };
  const change = { ...scope, ranges: array("KnowledgeMarginPair") };
  const changeKeys = ["tier", "mode", "ranges"];
  const commit = { versionToken: token, reviewToken: token, operationId: id };
  const commitKeys = [...Object.keys(commit), "decision"];
  const proposal = { ...change, ...line, componentName: text };
  const proposalKeys = [...changeKeys, ...Object.keys(line)];
  const bound = { type: "string", enum: ["minimumBps", "maximumBps"] };
  return {
    KnowledgeMarginEditField: { oneOf: [
      strictObject(["mode", "key", "bound"], { mode: { type: "string", enum: ["pmc", "sub_vendor"] }, key: { type: "string", enum: ["margin"] }, bound }),
      strictObject(["mode", "component", "key", "bound"], { mode: { type: "string", enum: ["in_house"] }, component: scope.component, key: { type: "string", enum: ["labor", "material"] }, bound })
    ] },
    KnowledgeMarginPair: strictObject(["key", "minimumBps", "maximumBps"], {
      key: { type: "string", enum: ["margin", "labor", "material"] },
      minimumBps: { ...count, maximum: 9999 }, maximumBps: { ...count, maximum: 9999 }
    }),
    KnowledgeMarginObservedPair: strictObject(["key", "minimumBps", "maximumBps"], {
      key: { type: "string", enum: ["margin", "labor", "material"] },
      minimumBps: { ...count, nullable: true }, maximumBps: { ...count, nullable: true }
    }),
    KnowledgeMarginDefault: strictObject([...changeKeys, "provenance"], {
      ...change, provenance: { type: "string", enum: ["existing", "approved", "unset"] }, componentName: text,
      resolution: { type: "string", enum: ["shared", "suggested", "choose", "unset"] }, canApplyPrefilled: { type: "boolean" },
      choices: { type: "array", items: strictObject(["ranges"], { component: scope.component, componentName: text, ranges: change.ranges }) }
    }),
    KnowledgeMarginCandidate: strictObject(proposalKeys, {
      ...proposal, proposals: { type: "array", items: strictObject(proposalKeys, proposal) }, requiresDefault: { type: "boolean" }
    }),
    KnowledgeMarginIssue: strictObject(["tier", "mode", ...Object.keys(line), "reason"], { ...scope, ...line, reason: text, componentName: text }),
    KnowledgeMarginMatrix: strictObject([...Object.keys(location), "versionToken", "baselineVersion", "totalMainLines", "defaults", "exceptions", "issues"], {
      ...location, versionToken: token, baselineVersion: count, totalMainLines: count,
      defaults: array("KnowledgeMarginDefault"), exceptions: { ...array("KnowledgeMarginCandidate"), description: "Saved manual margin edits that still need review." }, issues: array("KnowledgeMarginIssue")
    }),
    KnowledgeMarginEdit: strictObject(["kind", "changes"], {
      kind: { type: "string", enum: ["edit"] }, changes: {
        type: "array", minItems: 1, items: strictObject(changeKeys, { ...change, ranges: { ...change.ranges, minItems: 1, maxItems: 2 } }),
        description: "Each scope is unique. Shared In-house edits omit component and supply Labour and Material pairs. Legacy In-house edits identify one component. PMC and Sub-vendor require one margin pair."
      }
    }),
    KnowledgeMarginApproval: strictObject(["kind", "candidate"], {
      kind: { type: "string", enum: ["approve"] }, candidate: { ...strictObject(["tier", "mode", "mainLineId"], { ...scope, mainLineId: id }), description: "For In-house, component identifies the exact saved proposal selected for review." }
    }),
    KnowledgeMarginPreviewInput: strictObject(["versionToken", "decision"], {
      versionToken: token, inHouseScope, decision: { oneOf: [ref("KnowledgeMarginEdit"), ref("KnowledgeMarginApproval")] }
    }),
    KnowledgeMarginDefaultsInput: strictObject(commitKeys, { ...commit, inHouseScope, decision: ref("KnowledgeMarginEdit") }),
    KnowledgeMarginApprovalInput: strictObject(commitKeys, { ...commit, inHouseScope, decision: ref("KnowledgeMarginApproval") }),
    KnowledgeMarginPreview: strictObject([...Object.keys(location), "reviewToken", "impacts"], {
      ...location, reviewToken: token, impacts: { type: "array", items:
        strictObject([...changeKeys, "previous", "affected", "competing", "excluded", "blockers"], {
          ...change, previous: array("KnowledgeMarginPair"), affected: { type: "array", items: strictObject(Object.keys(line), line) },
          competing: array("KnowledgeMarginCandidate"), excluded: array("KnowledgeMarginIssue"), blockers: array("KnowledgeMarginIssue"),
          componentChanges: { type: "array", items: strictObject([...Object.keys(line), "component", "previous"],
            { ...line, component: scope.component, componentName: text, previous: array("KnowledgeMarginObservedPair") }) }
        }) }
    }),
    KnowledgeMarginCommitResult: strictObject([...Object.keys(location), "operationId", "alreadyApplied", "updatedMainLineIds"], {
      ...location, operationId: id, alreadyApplied: { type: "boolean" }, updatedMainLineIds: { type: "array", items: id }
    })
  };
}

function strictObject(required: readonly string[], properties: Readonly<Record<string, unknown>>): OpenApiObject {
  return { type: "object", additionalProperties: false, ...(required.length ? { required } : {}), properties };
}

function pageSchema(itemSchema: string): OpenApiObject {
  return strictObject(["items", "pagination"], {
    items: { type: "array", items: ref(itemSchema) },
    pagination: ref("Pagination")
  });
}

function nullableRef(name: string): OpenApiObject {
  return { allOf: [ref(name)], nullable: true };
}

function sectionPayloadKeys(sectionKey: string): readonly string[] {
  const keys: Readonly<Record<string, readonly string[]>> = {
    design: ["itemNature", "answers", "details", "discussedVendorId", "poApprovalChecklist"],
    overview: ["description", "uomId", "priorityId", "closurePriority", "applicableRoomCategories", "surfaceIds", "modeIds", "sectionApplicability", "clientVisible", "showByDefault", "selectionNeeded", "applicableTiers", "dimensionsMandatory"],
    pricing: ["specifications", "brands", "technicalDescription", "qualityLevel", "internalVendorNotes", "priceEntries"],
    "quantity-margin": ["quantitySlabs", "slabRates", "gapBehavior", "startMarginBps", "bottomMarginBps", "pmcMarkupBps", "wastageBps", "previewInputs"],
    scope: ["modeIds", "surfaceIds", "exclusions"],
    recommendations: ["recommendations", "exclusions", "budgetAlterations"],
    quality: ["parameters"],
    execution: ["steps", "productivity"],
    advanced: ["dependencies", "modeOverrides", "revisionLineage", "modeConfigurations", "modeDescription", "modeCalculation", "modeCalculations", "inHouseComponents", "inHouseUsage", "inHousePresetComponentIds", "pmcMarginBps", "pmcMinimumMarginBps", "subVendorMarginBps", "subVendorMinimumMarginBps"]
  };
  return keys[sectionKey] ?? [];
}

function sectionPayloadProperties(sectionKey: string): Readonly<Record<string, unknown>> {
  const properties = Object.fromEntries(
    sectionPayloadKeys(sectionKey).map((key) => [key, {}])
  );
  if (sectionKey === "overview") {
    properties.applicableRoomCategories = { type: "array", uniqueItems: true, maxItems: ROOM_CATEGORIES.length, items: { type: "string", enum: ROOM_CATEGORIES.map(category => category.id) }, description: "Room and place categories in which this Main Line can be newly assigned. Missing or empty means all rooms." };
    properties.closurePriority = { type: "string", enum: ["P1", "P2", "P3"], description: "Optional closure priority for this Main Line revision. Omit when unselected." };
    properties.showByDefault = { type: "boolean", default: false, description: "Show an eligible Main Line in default estimation browsing. Missing values mean No. Explicit additions, recommendations and existing estimate rows remain available." };
    properties.selectionNeeded = { type: "boolean", description: "Optional selection-needed setting for this Main Line revision. Missing values display as No without persisting a default. Together with physical sample approval in Design, makes included project items eligible for same-Main-Line material selection at Client kickoff." };
    properties.dimensionsMandatory = { type: "boolean", default: false, description: "Require positive Length, Width and Height at estimation. Quantity is Length × Width in the configured supported area UOM; Height is recorded only." };
    properties.applicableTiers = { type: "array", maxItems: 3, uniqueItems: true, items: { type: "string", enum: [...KNOWLEDGE_MODE_TIERS] }, description: "Absent means Signature. An empty array hides all Mode tier tabs while retaining their saved configuration." };
    properties.clientVisible = { type: "boolean", default: true,
      description: "Whether this line appears on the Client estimate screen. Does not change internal visibility, totals, quotations or PDFs. Missing legacy values mean Yes." };
  }
  if (sectionKey === "design") {
    properties.itemNature = { type: "string", enum: ["standard", "custom"], default: "standard" };
    properties.answers = { type: "object", additionalProperties: false,
      properties: Object.fromEntries(DESIGN_RULE_KEYS.map((key) => [key, { type: "boolean", default: false }])) };
    properties.details = { type: "object", additionalProperties: false,
      properties: Object.fromEntries(DESIGN_RULE_KEYS.map((key) => [key, { type: "string", maxLength: 4000 }])) };
    properties.discussedVendorId = { type: "string", nullable: true, maxLength: 128 };
    properties.poApprovalChecklist = { type: "array", maxItems: 50, items: strictObject(["id", "text"], {
      id: { type: "string", minLength: 1, maxLength: 128 }, text: { type: "string", minLength: 1, maxLength: 1000 }
    }) };
  }
  if (sectionKey === "recommendations") {
    const commonBudgetAlterationProperties = {
      id: { type: "string" }, trigger: { type: "string", enum: ["added", "removed"] },
      action: { type: "string", enum: ["add", "remove"] }, requirement: { type: "string", enum: ["must", "can"] },
      targetBasketId: { type: "string" },
      reason: { type: "string", minLength: 1, maxLength: 4000 }, active: { type: "boolean" }
    };
    properties.budgetAlterations = {
      type: "array", maxItems: 100,
      description: "Conditional scope guidance for this Main Line. Absent targetKind is the legacy main_line shape. New writes identify either one Main Line or a whole non-empty Sub Basket. Must/can actions are proposals, not automatic estimate mutations.",
      items: { oneOf: [
        { type: "object", additionalProperties: false,
          required: ["id", "trigger", "action", "requirement", "targetType", "targetBasketId", "targetSubBasketId", "targetMainLineId", "reason", "active"],
          properties: {
            ...commonBudgetAlterationProperties,
            targetKind: { type: "string", enum: ["main_line"], description: "Optional only for legacy-compatible Main-Line rows; new writes include it." },
            targetType: { type: "string", enum: ["catalog", "temporary"] },
            targetSubBasketId: { type: "string", nullable: true }, targetMainLineId: { type: "string" }
          }
        },
        { type: "object", additionalProperties: false,
          required: ["id", "trigger", "action", "requirement", "targetKind", "targetType", "targetBasketId", "targetSubBasketId", "targetMainLineId", "reason", "active"],
          properties: {
            ...commonBudgetAlterationProperties,
            targetKind: { type: "string", enum: ["sub_basket"] },
            targetType: { type: "string", nullable: true, enum: [null] },
            targetSubBasketId: { type: "string" },
            targetMainLineId: { type: "string", nullable: true, enum: [null] }
          }
        }
      ] }
    };
  }
  if (sectionKey === "advanced") {
    properties.modeDescription = { type: "string", minLength: 1, maxLength: 4_000, nullable: true };
    properties.modeCalculation = { ...nullableRef("KnowledgeModeCalculationSettings"), deprecated: true,
      description: "Legacy shared settings, retained for compatibility. New edits use modeCalculations." };
    properties.modeCalculations = { anyOf: [ref("KnowledgeModeCalculations"), ref("KnowledgeModeCalculationsWithComponents")],
      description: "When inHouseComponents is present, old In-house fields are preserved but are no longer used or validated as current costs." };
    properties.inHouseUsage = { type: "string", enum: ["estimator", "execution"], description: "Optional scoped In-house policy. Both choices use the Super Admin preset; Execution permits authorized Procurement component detail." };
    properties.inHousePresetComponentIds = { type: "array", maxItems: 50, uniqueItems: true, items: { type: "string", minLength: 1, maxLength: 128 }, description: "Required with inHouseUsage. IDs must belong to this scope. An empty preset is incomplete and cannot be priced." };
    properties.inHouseComponents = { type: "array", maxItems: 50, items: ref("KnowledgeInHouseComponent"),
      description: "Independent component scopes with stable IDs and unique Main Basket/Sub Basket references. Absent retains legacy pricing. Present requires an explicit estimate selection unless inHouseUsage supplies the authoritative preset; empty never restores legacy costs." };
    properties.pmcMarginBps = {
      type: "integer", minimum: 1_000, maximum: 2_000, nullable: true,
      description: "Maximum PMC margin in integer basis points, from 10% to 20% inclusive. When pmcMinimumMarginBps is absent, legacy data reads as an equal Min./Max. pair without a write. An explicit minimum requires a complete ordered pair or both values empty."
    };
    properties.pmcMinimumMarginBps = {
      type: "integer", minimum: 1_000, maximum: 2_000, nullable: true,
      description: "Minimum PMC margin in integer basis points, from 10% to 20% inclusive and no greater than pmcMarginBps. Absence inherits the effective legacy maximum without persisting it; explicit null never inherits. An explicit partial pair is invalid; both values empty remain allowed."
    };
    properties.subVendorMarginBps = {
      type: "integer", minimum: 0, maximum: 9_500, multipleOf: 500, nullable: true,
      description: "Maximum Lisno margin for Sub-Vendor execution, in integer basis points from 0 to 9500, in multiples of 500 (0% to 95%, in steps of 5%). When subVendorMinimumMarginBps is absent, legacy data reads as equal Min./Max. margins without writes. An explicit minimum requires a complete ordered pair or both values empty. Historical multiples of 5%, including 10%, are valid without rewriting data. Historical off-step values remain readable and require correction before saving or activation. Never inherits PMC margin or generic markup."
    };
    properties.subVendorMinimumMarginBps = {
      type: "integer", minimum: 0, maximum: 9_500, multipleOf: 500, nullable: true,
      description: "Minimum Lisno margin for Sub-Vendor execution, in integer basis points from 0 to 9500, in multiples of 500 (0% to 95%, in steps of 5%) and no greater than subVendorMarginBps. Absence inherits the effective legacy maximum without persisting it; explicit null never inherits. An explicit partial pair is invalid; both values empty remain allowed."
    };
    properties.modeConfigurations = {
      type: "array",
      items: ref("KnowledgeModeConfiguration")
    };
  }
  if (sectionKey === "pricing") {
    properties.specifications = {
      type: "array",
      maxItems: AI_ESTIMATOR_KNOWLEDGE_MAX_SPECIFICATION_FIELDS,
      items: ref("KnowledgeSpecification")
    };
    properties.brands = {
      type: "array",
      maxItems: AI_ESTIMATOR_KNOWLEDGE_MAX_ARRAY_ITEMS,
      description: "Brands local to this Pricing payload. These identities are separate from reusable procurement Vendor masters.",
      items: ref("KnowledgeBrand")
    };
    properties.priceEntries = {
      type: "array",
      description: "Use set_budget for business writes. Legacy append commands use null Specification scope. Same-revision immutable references may retain historical non-null Specification lineage.",
      items: ref("KnowledgePriceEntryCommand")
    };
  }
  if (sectionKey === "quantity-margin") {
    properties.quantitySlabs = {
      type: "array",
      maxItems: AI_ESTIMATOR_KNOWLEDGE_MAX_ARRAY_ITEMS,
      description: "Legacy ordered quantity ranges that adjust an immutable effective price by basis points.",
      items: ref("KnowledgeQuantitySlab")
    };
    properties.slabRates = {
      type: "array",
      maxItems: AI_ESTIMATOR_KNOWLEDGE_MAX_ARRAY_ITEMS,
      description: "Priced slab inputs. They do not participate in runtime effective-price selection.",
      items: ref("KnowledgeSlabRate")
    };
    properties.gapBehavior = {
      type: "string",
      enum: [...AI_ESTIMATOR_KNOWLEDGE_QUANTITY_GAP_BEHAVIORS],
      description: "Required only when legacy quantitySlabs contains at least one row."
    };
  }
  return properties;
}
