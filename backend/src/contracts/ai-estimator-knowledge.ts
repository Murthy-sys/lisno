import type { KnowledgeModeConfigurationScope, KnowledgeModeTier } from "../domain/ai-estimator-knowledge-mode-tiers.js";
export type { DesignRules, DesignRuleKey } from "../domain/main-line-design-rules.js";
import type {
  KnowledgeAvailabilityState,
  KnowledgeCompletenessState,
  KnowledgeDurationUnit,
  KnowledgeItemStatus,
  KnowledgeMasterStatus,
  KnowledgeModeFieldType,
  KnowledgeModeKind,
  KnowledgeExecutionSource,
  KnowledgeQuantityGapBehavior,
  KnowledgeQualityParameterType,
  KnowledgeRevisionStatus,
  KnowledgeSectionApplicability,
  KnowledgeSectionKey,
  KnowledgeSpecificationFieldType,
  KnowledgeTaxTreatment,
  KnowledgeVersionStatus
} from "../domain/ai-estimator-knowledge.js";
import type { KnowledgePrioritySemanticTier } from "../domain/ai-estimator-knowledge-priority.js";

export type { KnowledgePrioritySemanticTier } from "../domain/ai-estimator-knowledge-priority.js";

export type KnowledgeStableId = string;
export type KnowledgeCanonicalDecimal = string;
export type KnowledgePaise = number;
export type KnowledgeBasisPoints = number;
export type KnowledgeQualitySeverity = "critical" | "major" | "minor";
export type KnowledgeQualityPerformer = "site" | "pm" | "procurement" | "vendor";
export type KnowledgeQualityControlOptionKind = "frequency" | "performer";
/** Public custom-option reference. Runtime validation requires qco_<24 lowercase hex>. */
export type KnowledgeQualityControlOptionReference = `qco_${string}`;

export type KnowledgeSpecificationBrandPrefill =
  | { readonly status: "ready"; readonly names: readonly string[] }
  | { readonly status: "unavailable"; readonly reason: "invalid_source" | "too_many_brands" };

export interface KnowledgeSpecificationItemName {
  readonly name: string;
  readonly brandPrefill?: KnowledgeSpecificationBrandPrefill;
}

export interface KnowledgeSpecificationItemNameListParams {
  readonly search?: string;
  readonly limit?: number;
  readonly offset?: number;
  readonly checkName?: string;
}

export interface KnowledgeSpecificationItemNameListResponse {
  readonly items: readonly KnowledgeSpecificationItemName[];
  readonly pagination: { readonly limit: number; readonly offset: number; readonly total: number; readonly hasMore: boolean };
  readonly exactMatch: KnowledgeSpecificationItemName | null;
  readonly similarItems: readonly KnowledgeSpecificationItemName[];
}

export interface KnowledgeActorMetadata {
  createdById: KnowledgeStableId;
  updatedById: KnowledgeStableId;
  createdAt: string;
  updatedAt: string;
}

export interface KnowledgeVersionedResource extends KnowledgeActorMetadata {
  id: KnowledgeStableId;
  version: number;
}

/** Append-only reusable value for a Quality Parameter control. */
export interface KnowledgeQualityControlOption extends KnowledgeVersionedResource {
  kind: KnowledgeQualityControlOptionKind;
  name: string;
}

export interface KnowledgeQualityControlOptionListResponse {
  items: KnowledgeQualityControlOption[];
}

export interface KnowledgeCreateQualityControlOptionInput {
  kind: KnowledgeQualityControlOptionKind;
  name: string;
}

export interface KnowledgeMaster extends KnowledgeVersionedResource {
  code: string;
  name: string;
  description: string | null;
  displayOrder: number;
  status: KnowledgeMasterStatus;
}

export interface KnowledgeUom extends KnowledgeMaster {
  decimalScale: 0 | 1 | 2 | 3;
}

export type KnowledgeSurface = KnowledgeMaster;

export interface KnowledgePriority extends KnowledgeMaster {
  semanticTier?: KnowledgePrioritySemanticTier;
}

export interface KnowledgeTaxVersion extends KnowledgeVersionedResource {
  taxRuleId: KnowledgeStableId;
  versionNumber: number;
  rateBps: KnowledgeBasisPoints;
  treatment: KnowledgeTaxTreatment;
  applicability: string;
  effectiveFrom: string;
  effectiveTo: string | null;
  status: KnowledgeVersionStatus;
}

export interface KnowledgeCompletenessFinding {
  code: string;
  sectionKey: KnowledgeSectionKey;
  message: string;
  blocking: boolean;
}

export interface KnowledgeSectionCompleteness {
  sectionKey: KnowledgeSectionKey;
  state: KnowledgeCompletenessState;
  findings: KnowledgeCompletenessFinding[];
}

export interface KnowledgeCompletenessSummary {
  percentage: number;
  sections: KnowledgeSectionCompleteness[];
  blockers: KnowledgeCompletenessFinding[];
  warnings: KnowledgeCompletenessFinding[];
}

export interface KnowledgeTemporaryMainLineReference {
  mainLineId: string;
  mainLineName: string;
  basketId: string;
  basketName: string;
  subBasketId: string | null;
  subBasketName: string | null;
  status: KnowledgeItemStatus;
  revisionId: string;
  revisionStatus: "draft" | "active";
  rules: Array<Pick<KnowledgeBudgetAlteration, "id" | "trigger" | "action" | "requirement" | "reason" | "active"> & {
    /** Absent identifies a legacy Main-Line rule. */
    targetKind?: "main_line" | "sub_basket";
  }>;
}

export interface KnowledgeItemListItem extends KnowledgeVersionedResource {
  estimationVisibility: "internal" | "external";
  itemType?: "main_line" | "temporary";
  /** Temporary catalog placeholders remain unresolved regardless of lifecycle or section completeness. */
  completionRequired: boolean;
  linkedMainLines?: KnowledgeTemporaryMainLineReference[];
  basketId: KnowledgeStableId;
  basketName: string;
  subBasketId?: KnowledgeStableId | null;
  subBasketName?: string | null;
  mainLineId: KnowledgeStableId;
  mainLineName: string;
  description: string | null;
  status: KnowledgeItemStatus;
  activeRevisionId: KnowledgeStableId | null;
  draftRevisionId: KnowledgeStableId | null;
  revisionNumber: number | null;
  uomId: KnowledgeStableId | null;
  priorityId: KnowledgeStableId | null;
  modeIds: KnowledgeStableId[];
  surfaceIds: KnowledgeStableId[];
  vendorIds: KnowledgeStableId[];
  /** Current display projection, including the Main Basket checklist when configured. */
  completeness: KnowledgeCompletenessSummary;
  allowedActions: string[];
}

export interface KnowledgeMaterialConfiguration {
  description?: string;
  brandId?: KnowledgeStableId;
  packSize?: string;
  minimumOrderQuantity?: number;
  verificationBeforeDelivery?: boolean;
  verificationAfterDelivery?: boolean;
  leadTime?: "under_1_day" | "under_3_days" | "under_7_days" | "15_days";
  stockCheckRequired?: boolean;
  materialTypeId?: KnowledgeStableId;
  pricePaise?: KnowledgePaise;
  specification?: { definitionId: KnowledgeStableId; values: Record<string, string | boolean> };
  packQuantity?: { quantity: string; unit: string };
  materialGroupId?: KnowledgeStableId;
  consumption?: { workUomId: KnowledgeStableId; unitsPerWorkUnit: string; materialUnit: string };
}

export interface KnowledgeMaterialItem extends KnowledgeMaterialConfiguration {
  id: KnowledgeStableId;
}

export interface KnowledgeRevision extends KnowledgeVersionedResource {
  category?: "work" | "material";
  material?: KnowledgeMaterialConfiguration | null;
  materialItems?: KnowledgeMaterialItem[];
  mainLineId: KnowledgeStableId;
  revisionNumber: number;
  status: KnowledgeRevisionStatus;
  sourceRevisionId: KnowledgeStableId | null;
  contentDigest: string | null;
  /** Stored item-revision snapshot; shared Basket edits do not rewrite this history. */
  completeness: KnowledgeCompletenessSummary;
  activatedAt: string | null;
  activatedById: KnowledgeStableId | null;
  supersededAt: string | null;
  supersededById: KnowledgeStableId | null;
}

export interface KnowledgeSectionEnvelope<TPayload = unknown>
  extends KnowledgeVersionedResource {
  mainLineId: KnowledgeStableId;
  revisionId: KnowledgeStableId;
  sectionKey: KnowledgeSectionKey;
  applicability: KnowledgeSectionApplicability;
  payload: TPayload;
  modeTier?: KnowledgeModeConfigurationScope;
  referenceState?: KnowledgeSectionReferenceState;
}

export interface KnowledgeSectionReferenceState {
  specificationIds: KnowledgeStableId[];
}

export interface KnowledgeSectionMutationEnvelope<TPayload = unknown>
  extends KnowledgeSectionEnvelope<TPayload> {
  aggregateVersion: number;
}

export interface KnowledgeTierDescriptionInitializationInput {
  readonly expectedVersion: number;
  readonly expectedAggregateVersion: number;
}

export interface KnowledgeTierDescriptionInitializationResult {
  readonly mainLineId: string;
  readonly revisionId: string;
  readonly version: number;
  readonly aggregateVersion: number;
  readonly sourceTier: KnowledgeModeTier | null;
  readonly copiedTiers: readonly KnowledgeModeTier[];
}

export interface KnowledgeQuantitySlab {
  id: KnowledgeStableId;
  minimumQuantity: KnowledgeCanonicalDecimal;
  maximumQuantity: KnowledgeCanonicalDecimal | null;
  adjustmentBps: number;
}

export interface KnowledgeSlabRate {
  id: KnowledgeStableId;
  specificationId: KnowledgeStableId;
  uomId: KnowledgeStableId;
  quantity: KnowledgeCanonicalDecimal;
  unitRatePaise: KnowledgePaise;
}

export interface KnowledgeQuantityRules {
  gapBehavior: KnowledgeQuantityGapBehavior;
  slabs: KnowledgeQuantitySlab[];
}

export interface KnowledgeDescriptiveSpecification {
  id: KnowledgeStableId;
  name: string;
  description?: string | null;
}

/** @deprecated Use KnowledgeDescriptiveSpecification for current writes. */
export type KnowledgeLegacySpecification = KnowledgeDescriptiveSpecification;

interface KnowledgeCanonicalSpecificationBase {
  id: KnowledgeStableId;
  name: string;
  description?: string | null;
}

/** @deprecated Typed Specification rows are retained only for stored-data compatibility. */
export type KnowledgeCanonicalSpecification =
  | (KnowledgeCanonicalSpecificationBase & {
      type: Extract<KnowledgeSpecificationFieldType, "text" | "textarea">;
      options: [];
      value: string | null;
    })
  | (KnowledgeCanonicalSpecificationBase & {
      type: Extract<KnowledgeSpecificationFieldType, "number">;
      options: [];
      value: KnowledgeCanonicalDecimal | null;
    })
  | (KnowledgeCanonicalSpecificationBase & {
      type: Extract<KnowledgeSpecificationFieldType, "radio" | "dropdown">;
      options: string[];
      value: string | null;
    })
  | (KnowledgeCanonicalSpecificationBase & {
      type: Extract<KnowledgeSpecificationFieldType, "checkbox">;
      options: [];
      value: boolean;
    });

export type KnowledgeSpecification =
  | KnowledgeDescriptiveSpecification
  | KnowledgeCanonicalSpecification;

/** @deprecated Compatibility-only. New Budgeting writes use KnowledgeBudgetSetCommand. */
export interface KnowledgePriceEntryAppendCommand {
  operation: "append";
  priceEntryId: KnowledgeStableId;
  vendorId: KnowledgeStableId;
  uomId: KnowledgeStableId;
  specificationId: null;
  modeId: KnowledgeStableId | null;
  taxRuleId: KnowledgeStableId;
  taxVersionId: KnowledgeStableId;
  inputAmountPaise: KnowledgePaise;
  treatment: KnowledgeTaxTreatment;
  effectiveFrom: string;
  effectiveTo: string | null;
  status: KnowledgeVersionStatus;
}

export interface KnowledgeBudgetSetCommand {
  operation: "set_budget";
  sourcePriceVersionId?: KnowledgeStableId | null;
  vendorId: KnowledgeStableId;
  uomId: KnowledgeStableId;
  inputAmountPaise: KnowledgePaise;
  effectiveFrom: string;
  effectiveTo: string | null;
}

export interface KnowledgePriceEntryReference {
  operation: "reference";
  priceEntryId: KnowledgeStableId;
  priceVersionId: KnowledgeStableId;
}

export type KnowledgePriceEntryCommand =
  | KnowledgeBudgetSetCommand
  | KnowledgePriceEntryAppendCommand
  | KnowledgePriceEntryReference;

export interface KnowledgeRecommendation {
  id: KnowledgeStableId;
  name: string;
  priorityId: KnowledgeStableId;
  reason: string | null;
  dependency: boolean;
  active: boolean;
}

/** Conditional scope guidance, never an instruction to mutate an estimate automatically. */
interface KnowledgeBudgetAlterationBase {
  id: KnowledgeStableId;
  trigger: "added" | "removed";
  action: "add" | "remove";
  requirement: "must" | "can";
  targetBasketId: KnowledgeStableId;
  reason: string;
  active: boolean;
}

export interface KnowledgeMainLineBudgetAlteration extends KnowledgeBudgetAlterationBase {
  /** Absent on legacy rows; new and edited rows write this discriminator explicitly. */
  targetKind?: "main_line";
  targetType: "catalog" | "temporary";
  targetSubBasketId: KnowledgeStableId | null;
  targetMainLineId: KnowledgeStableId;
}

export interface KnowledgeSubBasketBudgetAlteration extends KnowledgeBudgetAlterationBase {
  targetKind: "sub_basket";
  targetType: null;
  targetSubBasketId: KnowledgeStableId;
  targetMainLineId: null;
}

/** Conditional scope guidance, never an instruction to mutate an estimate automatically. */
export type KnowledgeBudgetAlteration =
  | KnowledgeMainLineBudgetAlteration
  | KnowledgeSubBasketBudgetAlteration;

export interface KnowledgeExclusion {
  id: KnowledgeStableId;
  name: string;
  reason: string | null;
  active: boolean;
}

export interface KnowledgeQualityParameter {
  id: KnowledgeStableId;
  type: KnowledgeQualityParameterType;
  label: string;
  unit: string | null;
  allowedValues: string[];
  minimum: KnowledgeCanonicalDecimal | null;
  maximum: KnowledgeCanonicalDecimal | null;
  defaultValue: unknown;
  required: boolean;
  category: string | null;
  active: boolean;
  instructions?: string | null;
  acceptanceCriteria?: string | null;
  stage?: string | null;
  checkMethod?: "visual" | "measurement" | "functional_test" | "document_review" | null;
  severity?: KnowledgeQualitySeverity | null;
  /**
   * Shared-checklist saves use a built-in KnowledgeQualityPerformer code or a
   * stable, correct-kind quality-control-option reference. Historical immutable
   * revisions may contain another string and remain readable.
   */
  responsibleRole?: string | null;
  failureAction?: string | null;
  /**
   * Shared-checklist saves use a canonical built-in frequency mapping or
   * { method: "all", unit: qco_<reference> } for a reusable custom frequency,
   * both validated at the PUT boundary. Other structurally valid values remain
   * readable for immutable legacy revisions.
   */
  sampling?: { method: "all" | "percentage" | "fixed_count"; value?: number | null; unit: string } | null;
  evidence?: { photos: boolean; documents: boolean; video: boolean; minPhotosPerSample?: number | null; instructions?: string | null } | null;
}

export interface KnowledgeModeField {
  id: KnowledgeStableId;
  type: KnowledgeModeFieldType;
  label: string;
  options: string[];
}

export interface KnowledgePmcScopeItem {
  id: KnowledgeStableId;
  name: string;
  selected: boolean;
}

interface KnowledgeModeConfigurationBase {
  id: KnowledgeStableId;
  fields: KnowledgeModeField[];
}

export type KnowledgeModeConfiguration =
  | (KnowledgeModeConfigurationBase & {
      modeKind: Extract<KnowledgeModeKind, "pmc">;
      inclusions?: KnowledgePmcScopeItem[];
      exclusions?: KnowledgePmcScopeItem[];
      executionSource?: never;
      modeId?: never;
    })
  | (KnowledgeModeConfigurationBase & {
      modeKind: Extract<KnowledgeModeKind, "execution">;
      executionSource: Extract<KnowledgeExecutionSource, "sub_vendor">;
      inclusions?: never;
      exclusions?: never;
      modeId?: never;
    })
  | (KnowledgeModeConfigurationBase & {
      modeKind: Extract<KnowledgeModeKind, "execution">;
      executionSource: Extract<KnowledgeExecutionSource, "in_house">;
      inclusions?: KnowledgePmcScopeItem[];
      exclusions?: KnowledgePmcScopeItem[];
      modeId?: never;
    })
  | (KnowledgeModeConfigurationBase & {
      modeKind?: never;
      executionSource?: never;
      modeId: KnowledgeStableId;
    });

export interface KnowledgeExecutionStep {
  id: KnowledgeStableId;
  order: number;
  name: string;
  description: string | null;
  durationValue: KnowledgeCanonicalDecimal | null;
  durationUnit: KnowledgeDurationUnit | null;
  crewSize: number | null;
  skillType: string | null;
  mandatory: boolean;
  parallelizable: boolean;
  active: boolean;
  dependencyStepIds: KnowledgeStableId[];
}

export interface KnowledgePreviewAmountComponent {
  amountPaise: KnowledgePaise;
  basisAmountPaise: KnowledgePaise;
  rateBps: KnowledgeBasisPoints | null;
}

export interface KnowledgeModeCalculationSettings {
  baseRatePaise: KnowledgePaise;
  lowQuantityLimit: KnowledgeCanonicalDecimal;
  /** Defaults to 1,000 (10%) whenever omitted. */
  impactBps?: KnowledgeBasisPoints;
  /** Legacy transport name; interpreted as minimum gross margin by the In-house preview. */
  minimumMarkupBps: KnowledgeBasisPoints;
  /** Legacy transport name; interpreted as starting gross margin by the In-house preview. */
  startingMarkupBps: KnowledgeBasisPoints;
}

/** Each scope owns its settings; null means that scope has not been configured. */
export type KnowledgeModeCalculations = Record<"pmc" | "sub_vendor", KnowledgeModeCalculationSettings | null> & (
  | { in_house_labor: KnowledgeModeCalculationSettings | null; in_house_material: KnowledgeModeCalculationSettings | null;
      /** Retained legacy In-house snapshot; split costs never inherit later changes. */
      in_house?: KnowledgeModeCalculationSettings | null }
  | { in_house: KnowledgeModeCalculationSettings | null; in_house_labor?: never; in_house_material?: never }
);

export interface KnowledgeModeCalculationPreview {
  revisedUnitRatePaise: KnowledgePaise;
  revisedAmountPaise: KnowledgePaise;
  floorPricePaise: KnowledgePaise;
  maximumDiscountBps: KnowledgeBasisPoints;
  discountBasis: "selling_price";
  totalPaise: KnowledgePaise;
  appliedImpactBps: KnowledgeBasisPoints;
  discount?: {
    rateBps: KnowledgeBasisPoints;
    totalBeforeDiscountPaise: KnowledgePaise;
    amountPaise: KnowledgePaise;
  };
}

/** Simulator inputs; PMC uses the separate saved margin, never Mode markups. */
export interface KnowledgePmcCalculationSettings {
  baseRatePaise: KnowledgePaise;
  lowQuantityLimit: KnowledgeCanonicalDecimal;
  impactBps?: KnowledgeBasisPoints;
  pmcMarginBps: KnowledgeBasisPoints;
}

export interface KnowledgePmcCalculationPreview {
  baseAmountPaise: KnowledgePaise;
  lowQuantityImpactAmountPaise: KnowledgePaise;
  revisedUnitRatePaise: KnowledgePaise;
  revisedAmountPaise: KnowledgePaise;
  totalPaise: KnowledgePaise;
  appliedImpactBps: KnowledgeBasisPoints;
  pmcMarginBps: KnowledgeBasisPoints;
  /** Rounded selling subtotal minus adjusted cost, preserved separately when discount is applied. */
  pmcMarginAmountPaise: KnowledgePaise;
  /** Adjusted cost divided by (1 - PMC margin), rounded half-up to integer paise. */
  totalBeforeDiscountPaise: KnowledgePaise;
  /** Adjusted cost preserved when a PMC discount reduces only the PMC charge. */
  finalVendorChargesPaise: KnowledgePaise;
  discount?: {
    rateBps: KnowledgeBasisPoints;
    totalBeforeDiscountPaise: KnowledgePaise;
    amountPaise: KnowledgePaise;
  };
}

/** Lisno margin is 0–9500 bps in 500-bps steps; selling price is adjusted cost / (1 - marginBps / 10000). */
export interface KnowledgeSubVendorCalculationSettings {
  baseRatePaise: KnowledgePaise;
  lowQuantityLimit: KnowledgeCanonicalDecimal;
  impactBps?: KnowledgeBasisPoints;
  subVendorMarginBps: KnowledgeBasisPoints;
}

/** Shares PMC's breakdown shape and rounded division selling-price arithmetic. */
export interface KnowledgeSubVendorCalculationPreview extends Omit<KnowledgePmcCalculationPreview, "pmcMarginBps" | "pmcMarginAmountPaise" | "finalVendorChargesPaise"> {
  subVendorMarginBps: KnowledgeBasisPoints;
  /** Rounded selling price minus adjusted cost, preserved separately when discount is applied. */
  subVendorMarginAmountPaise: KnowledgePaise;
  /** Signed remainder after the configured margin; can be negative for a large selling-price discount. */
  finalVendorChargesPaise: KnowledgePaise;
}

export interface KnowledgeInHouseCalculationSettings {
  labor: KnowledgeModeCalculationSettings;
  material: KnowledgeModeCalculationSettings;
}

export interface KnowledgeInHouseCalculationPreview {
  labor: KnowledgeModeCalculationPreview;
  material: KnowledgeModeCalculationPreview;
  totalPaise: KnowledgePaise;
}

export interface KnowledgePreview {
  modeCalculation?: KnowledgeModeCalculationPreview;
  inHouseCalculation?: KnowledgeInHouseCalculationPreview;
  pmcCalculation?: KnowledgePmcCalculationPreview;
  subVendorCalculation?: KnowledgeSubVendorCalculationPreview;
  formulaVersion: "knowledge-preview-v1";
  effectivePriceVersionId: KnowledgeStableId | null;
  taxVersionId: KnowledgeStableId | null;
  effectiveUnitRatePaise: KnowledgePaise | null;
  adjustedUnitRate: KnowledgePreviewAmountComponent | null;
  requiredQuantity: KnowledgeCanonicalDecimal | null;
  procurementQuantity: KnowledgeCanonicalDecimal | null;
  vendorPreTax: KnowledgePreviewAmountComponent | null;
  vendorTax: KnowledgePreviewAmountComponent | null;
  vendorTotal: KnowledgePreviewAmountComponent | null;
  startMargin: KnowledgePreviewAmountComponent | null;
  bottomMargin: KnowledgePreviewAmountComponent | null;
  pmcMarkup: KnowledgePreviewAmountComponent | null;
  duration: {
    raw: KnowledgeCanonicalDecimal;
    clamped: KnowledgeCanonicalDecimal;
    unit: KnowledgeDurationUnit;
  } | null;
}

export interface KnowledgeAvailability {
  sectionKey: KnowledgeSectionKey;
  state: KnowledgeAvailabilityState;
  reasonCode: string | null;
}

export interface KnowledgeContextLineage {
  mainLineId: KnowledgeStableId;
  revisionId: KnowledgeStableId;
  revisionNumber: number;
  priceVersionId: KnowledgeStableId | null;
  taxVersionId: KnowledgeStableId | null;
  formulaVersion: "knowledge-preview-v1";
  contentDigest: string;
  basketQualityRevisionId?: KnowledgeStableId;
  basketQualityContentDigest?: string;
  evaluatedAt: string;
}

export interface KnowledgeContext {
  lineage: KnowledgeContextLineage;
  availability: KnowledgeAvailability[];
  sections: Partial<Record<KnowledgeSectionKey, unknown>>;
  preview: KnowledgePreview | null;
  configuration: KnowledgeConfigurationContext;
}

export type KnowledgeCalculationScope = "pmc" | "sub_vendor" | "in_house_labor" | "in_house_material";

/** Active-revision settings for future analysis, separate from the legacy price-version preview. */
export interface KnowledgeConfigurationContext {
  formulaVersion: "mode-margin-v2";
  moneyUnit: "paise";
  percentageUnit: "basis_points";
  selection: {
    modeKind: KnowledgeModeKind | null;
    executionSource: KnowledgeExecutionSource | null;
  };
  uom: { id: string; name: string; decimalScale: number } | null;
  shared: {
    /** Saved wording only. The structured lists remain authoritative even if wording differs. */
    paragraph: string | null;
    scopeConfigurationId: string | null;
    inclusions: Array<{ id: string; name: string }>;
    exclusions: Array<{ id: string; name: string }>;
  };
  state: "ready" | "selection_required" | "not_configured" | "invalid";
  issues: Array<{ code: string; scope: KnowledgeCalculationScope | null }>;
  inHouseComponents?: Array<{ id: string; basketId: string; subBasketId: string | null;
    inclusions: Array<{ id: string; name: string }>; exclusions: Array<{ id: string; name: string }> }>;
  calculations: Array<{
    componentId?: string;
    componentBasketId?: string;
    componentSubBasketId?: string | null;
    scope: KnowledgeCalculationScope;
    source: "scoped" | "legacy_shared" | "legacy_in_house" | null;
    settings: Required<KnowledgeModeCalculationSettings> | null;
    /** Exact selling-price discount cap for In-house when quantity/UOM are known; legacy rate difference for untouched PMC/Sub-Vendor scopes. */
    maximumDiscountBps: number | null;
  }>;
}
