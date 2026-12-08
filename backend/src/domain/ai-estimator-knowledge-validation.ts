import { ROOM_CATEGORIES, isRoomCategoryId } from "./estimate-room-options.js";
import { isDeepStrictEqual } from "node:util";
import { type KnowledgeModeConfigurationScope, ADDITIONAL_KNOWLEDGE_MODE_CONFIGURATION_SCOPES, isKnowledgeModeSection, isKnowledgeModeTier, knowledgeModeTierPayload } from "./ai-estimator-knowledge-mode-tiers.js";
import { validateDesignRules } from "./main-line-design-rules.js";
import type {
  KnowledgeQualityPerformer,
  KnowledgeQualityParameter,
  KnowledgeQuantitySlab
} from "../contracts/ai-estimator-knowledge.js";
import { isKnowledgeQualityControlOptionReference } from "./ai-estimator-knowledge-quality-control-option.js";
import {
  AI_ESTIMATOR_KNOWLEDGE_BASIS_POINTS,
  AI_ESTIMATOR_KNOWLEDGE_DURATION_UNITS,
  AI_ESTIMATOR_KNOWLEDGE_EXECUTION_SOURCES,
  AI_ESTIMATOR_KNOWLEDGE_MAX_ARRAY_ITEMS,
  AI_ESTIMATOR_KNOWLEDGE_MAX_MODE_FIELDS,
  AI_ESTIMATOR_KNOWLEDGE_MAX_MODE_FIELD_OPTIONS,
  AI_ESTIMATOR_KNOWLEDGE_MAX_SPECIFICATION_FIELDS,
  AI_ESTIMATOR_KNOWLEDGE_MAX_SPECIFICATION_FIELD_OPTIONS,
  AI_ESTIMATOR_KNOWLEDGE_MAX_SHORT_TEXT,
  AI_ESTIMATOR_KNOWLEDGE_MAX_TEXT,
  AI_ESTIMATOR_KNOWLEDGE_MODE_FIELD_TYPES,
  AI_ESTIMATOR_KNOWLEDGE_MODE_KINDS,
  AI_ESTIMATOR_KNOWLEDGE_QUANTITY_GAP_BEHAVIORS,
  AI_ESTIMATOR_KNOWLEDGE_QUALITY_PARAMETER_TYPES,
  AI_ESTIMATOR_KNOWLEDGE_REVISION_STATUSES,
  AI_ESTIMATOR_KNOWLEDGE_SECTION_APPLICABILITY,
  AI_ESTIMATOR_KNOWLEDGE_SECTION_KEYS,
  AI_ESTIMATOR_KNOWLEDGE_SPECIFICATION_FIELD_TYPES,
  AI_ESTIMATOR_KNOWLEDGE_TAX_TREATMENTS,
  AI_ESTIMATOR_KNOWLEDGE_VERSION_STATUSES,
  AI_ESTIMATOR_KNOWLEDGE_MAX_MONEY_PAISE,
  normalizeKnowledgeIdentity,
  type KnowledgeQuantityGapBehavior,
  type KnowledgeSectionKey
} from "./ai-estimator-knowledge.js";
import { parseScaledDecimal } from "./ai-estimator-knowledge-calculation.js";
import { normalizeKnowledgeBudgetAlterationTarget } from "./ai-estimator-knowledge-recommendation.js";
import { readInHouseUsagePolicy } from "./in-house-usage-policy.js";

export type { KnowledgeCompletenessSectionInput } from "./ai-estimator-knowledge-completeness.js";

const MAX_SECTION_BYTES = 256 * 1024;
const MAX_OBJECT_KEYS = 100;
const MAX_NESTING_DEPTH = 10;

export interface KnowledgeValidationIssue {
  path: string;
  code: string;
  message: string;
}

export const SHARED_QUALITY_PERFORMERS = ["site", "pm", "procurement", "vendor"] as const satisfies readonly KnowledgeQualityPerformer[];

/**
 * Strict completeness rules for a new shared Main Basket checklist revision.
 *
 * Keep this separate from validateKnowledgeSectionPayload: the latter is the
 * compatibility validator used when reading immutable historical revisions,
 * which may predate these controls or contain an older custom role/frequency.
 */
export function validateSharedQualityChecklistForSave(
  parameters: unknown
): KnowledgeValidationIssue[] {
  const issues = validateKnowledgeSectionPayload("quality", { parameters });
  if (!Array.isArray(parameters)) return issues;

  parameters.forEach((value, index) => {
    if (value === null || Array.isArray(value) || typeof value !== "object") return;
    const row = value as Record<string, unknown>;
    const path = `payload.parameters.${index}`;

    if (row.severity === undefined || row.severity === null || row.severity === "") {
      issues.push({
        path: `${path}.severity`,
        code: "REQUIRED",
        message: "Select Critical, Major, or Minor."
      });
    }

    if (
      typeof row.responsibleRole !== "string" ||
      (!SHARED_QUALITY_PERFORMERS.includes(row.responsibleRole as KnowledgeQualityPerformer) &&
        !isKnowledgeQualityControlOptionReference(row.responsibleRole))
    ) {
      issues.push({
        path: `${path}.responsibleRole`,
        code: row.responsibleRole === undefined || row.responsibleRole === null || row.responsibleRole === ""
          ? "REQUIRED"
          : "NON_CANONICAL_PERFORMER",
        message: "Select an available Performed by value."
      });
    }

    validateCanonicalSharedQualityFrequency(row.sampling, `${path}.sampling`, issues);

    if (row.type === "number") {
      if (row.minimum === undefined || row.minimum === null || row.minimum === "") {
        issues.push({ path: `${path}.minimum`, code: "REQUIRED", message: "Enter the inclusive minimum accepted value." });
      }
      if (row.maximum === undefined || row.maximum === null || row.maximum === "") {
        issues.push({ path: `${path}.maximum`, code: "REQUIRED", message: "Enter the inclusive maximum accepted value." });
      }
      if (typeof row.unit !== "string" || row.unit.trim().length === 0) {
        issues.push({ path: `${path}.unit`, code: "REQUIRED", message: "Enter the pass-range measurement unit." });
      }
    }
  });

  return issues;
}

function validateCanonicalSharedQualityFrequency(
  value: unknown,
  path: string,
  issues: KnowledgeValidationIssue[]
): void {
  if (value === undefined || value === null) {
    issues.push({ path, code: "REQUIRED", message: "Select a frequency." });
    return;
  }
  if (Array.isArray(value) || typeof value !== "object") return;

  const sampling = value as Record<string, unknown>;
  if (sampling.method === "all") {
    if (
      !["unit", "room", "zone", "batch"].includes(String(sampling.unit)) &&
      !isKnowledgeQualityControlOptionReference(sampling.unit)
    ) {
      issues.push({
        path: `${path}.unit`,
        code: "NON_CANONICAL_FREQUENCY",
        message: "Select an available Frequency value."
      });
    }
    return;
  }
  if (sampling.method === "fixed_count") {
    if (sampling.value !== 1) {
      issues.push({
        path: `${path}.value`,
        code: "NON_CANONICAL_FREQUENCY",
        message: "Once per project must use a sample count of 1."
      });
    }
    if (sampling.unit !== "project") {
      issues.push({
        path: `${path}.unit`,
        code: "NON_CANONICAL_FREQUENCY",
        message: "Once per project must use the project scope."
      });
    }
    return;
  }
  if (typeof sampling.method === "string") {
    issues.push({
      path: `${path}.method`,
      code: "NON_CANONICAL_FREQUENCY",
      message: "Select Per unit, Per room, Per zone, Per batch, or Once per project."
    });
  }
}

export class KnowledgeValidationError extends Error {
  constructor(public readonly issues: KnowledgeValidationIssue[]) {
    super(issues.map((issue) => issue.message).join(" "));
    this.name = "KnowledgeValidationError";
  }
}

export interface KnowledgeEffectiveWindow {
  id: string;
  effectiveFrom: Date;
  effectiveTo: Date | null;
}

export function validateEffectiveWindow(
  window: KnowledgeEffectiveWindow
): KnowledgeValidationIssue[] {
  if (Number.isNaN(window.effectiveFrom.getTime())) {
    return [{ path: "effectiveFrom", code: "INVALID_DATE", message: "Effective start is invalid." }];
  }
  if (window.effectiveTo !== null) {
    if (Number.isNaN(window.effectiveTo.getTime())) {
      return [{ path: "effectiveTo", code: "INVALID_DATE", message: "Effective end is invalid." }];
    }
    if (window.effectiveFrom.getTime() >= window.effectiveTo.getTime()) {
      return [{
        path: "effectiveTo",
        code: "INVALID_EFFECTIVE_WINDOW",
        message: "Effective end must be later than effective start."
      }];
    }
  }
  return [];
}

export function findOverlappingEffectiveWindows(
  windows: readonly KnowledgeEffectiveWindow[]
): Array<[string, string]> {
  const sorted = [...windows].sort(
    (left, right) =>
      left.effectiveFrom.getTime() - right.effectiveFrom.getTime() ||
      left.id.localeCompare(right.id)
  );
  const overlaps: Array<[string, string]> = [];
  for (let index = 0; index < sorted.length; index += 1) {
    const current = sorted[index]!;
    if (validateEffectiveWindow(current).length > 0) continue;
    const currentEnd = current.effectiveTo?.getTime() ?? Number.POSITIVE_INFINITY;
    for (let nextIndex = index + 1; nextIndex < sorted.length; nextIndex += 1) {
      const next = sorted[nextIndex]!;
      if (next.effectiveFrom.getTime() >= currentEnd) break;
      if (validateEffectiveWindow(next).length === 0) {
        overlaps.push([current.id, next.id]);
      }
    }
  }
  return overlaps;
}

export function validateQuantitySlabs(input: {
  slabs: readonly KnowledgeQuantitySlab[];
  decimalScale: number;
  gapBehavior: KnowledgeQuantityGapBehavior;
}): KnowledgeValidationIssue[] {
  const issues: KnowledgeValidationIssue[] = [];
  if (input.slabs.length > AI_ESTIMATOR_KNOWLEDGE_MAX_ARRAY_ITEMS) {
    issues.push({ path: "slabs", code: "TOO_MANY_ITEMS", message: "Too many quantity slabs." });
    return issues;
  }
  let previousMaximum: bigint | null = null;
  const ids = new Set<string>();
  input.slabs.forEach((slab, index) => {
    const path = `slabs.${index}`;
    if (ids.has(slab.id)) {
      issues.push({ path: `${path}.id`, code: "DUPLICATE_ID", message: "Quantity slab IDs must be unique." });
    }
    ids.add(slab.id);
    try {
      const minimum = parseScaledDecimal(slab.minimumQuantity, input.decimalScale);
      const maximum = slab.maximumQuantity === null
        ? null
        : parseScaledDecimal(slab.maximumQuantity, input.decimalScale);
      if (maximum !== null && minimum >= maximum) {
        issues.push({ path: `${path}.maximumQuantity`, code: "INVALID_RANGE", message: "Quantity slab maximum must exceed its minimum." });
      }
      if (previousMaximum === null && index > 0) {
        issues.push({ path, code: "SLAB_AFTER_OPEN_END", message: "No slab may follow an open-ended slab." });
      } else if (previousMaximum !== null) {
        if (minimum < previousMaximum) {
          issues.push({ path: `${path}.minimumQuantity`, code: "SLAB_OVERLAP", message: "Quantity slabs cannot overlap." });
        } else if (minimum > previousMaximum && input.gapBehavior === "reject") {
          issues.push({ path: `${path}.minimumQuantity`, code: "SLAB_GAP", message: "Quantity slab gaps require no_adjustment behavior." });
        }
      }
      previousMaximum = maximum;
    } catch (error) {
      issues.push({ path, code: "INVALID_QUANTITY", message: error instanceof Error ? error.message : "Quantity is invalid." });
    }
    if (!Number.isSafeInteger(slab.adjustmentBps) || slab.adjustmentBps < 0 || slab.adjustmentBps > AI_ESTIMATOR_KNOWLEDGE_BASIS_POINTS) {
      issues.push({ path: `${path}.adjustmentBps`, code: "INVALID_BPS", message: "Quantity adjustment must be between 0 and 10000 basis points." });
    }
  });
  return issues;
}

export interface KnowledgeGraphEdge {
  fromId: string;
  toId: string;
}

export function validateAcyclicGraph(
  nodeIds: readonly string[],
  edges: readonly KnowledgeGraphEdge[]
): KnowledgeValidationIssue[] {
  const issues: KnowledgeValidationIssue[] = [];
  const nodes = new Set(nodeIds);
  const edgeKeys = new Set<string>();
  const adjacency = new Map<string, string[]>();
  for (const nodeId of nodes) adjacency.set(nodeId, []);

  edges.forEach((edge, index) => {
    const path = `edges.${index}`;
    if (!nodes.has(edge.fromId) || !nodes.has(edge.toId)) {
      issues.push({ path, code: "INVALID_REFERENCE", message: "Dependency references an unknown stable ID." });
      return;
    }
    if (edge.fromId === edge.toId) {
      issues.push({ path, code: "SELF_DEPENDENCY", message: "A resource cannot depend on itself." });
      return;
    }
    const key = `${edge.fromId}\u0000${edge.toId}`;
    if (edgeKeys.has(key)) {
      issues.push({ path, code: "DUPLICATE_EDGE", message: "Dependency edges must be unique." });
      return;
    }
    edgeKeys.add(key);
    adjacency.get(edge.fromId)!.push(edge.toId);
  });

  const visiting = new Set<string>();
  const visited = new Set<string>();
  const visit = (nodeId: string): boolean => {
    if (visiting.has(nodeId)) return true;
    if (visited.has(nodeId)) return false;
    visiting.add(nodeId);
    for (const targetId of adjacency.get(nodeId) ?? []) {
      if (visit(targetId)) return true;
    }
    visiting.delete(nodeId);
    visited.add(nodeId);
    return false;
  };
  if ([...nodes].some(visit)) {
    issues.push({ path: "edges", code: "DEPENDENCY_CYCLE", message: "Dependency graph cannot contain a cycle." });
  }
  return issues;
}

export function validateQualityParameter(
  parameter: KnowledgeQualityParameter
): KnowledgeValidationIssue[] {
  const issues: KnowledgeValidationIssue[] = [];
  if (!AI_ESTIMATOR_KNOWLEDGE_QUALITY_PARAMETER_TYPES.includes(parameter.type)) {
    issues.push({ path: "type", code: "INVALID_TYPE", message: "Quality parameter type is invalid." });
    return issues;
  }
  const choiceType = ["dropdown", "radio", "multi_select"].includes(parameter.type);
  if (choiceType && parameter.allowedValues.length === 0) {
    issues.push({ path: "allowedValues", code: "REQUIRED", message: "Choice parameters require allowed values." });
  }
  if (!choiceType && parameter.allowedValues.length > 0) {
    issues.push({ path: "allowedValues", code: "IRRELEVANT_FIELD", message: "Allowed values are valid only for choice parameters." });
  }
  const numeric = parameter.type === "number";
  if (!numeric && (parameter.minimum !== null || parameter.maximum !== null || parameter.unit !== null)) {
    issues.push({ path: "minimum", code: "IRRELEVANT_FIELD", message: "Numeric bounds and unit are valid only for number parameters." });
  }
  let minimum: bigint | null = null;
  let maximum: bigint | null = null;
  if (numeric) {
    try {
      minimum = parameter.minimum === null
        ? null
        : parseScaledDecimal(parameter.minimum, 6);
      maximum = parameter.maximum === null
        ? null
        : parseScaledDecimal(parameter.maximum, 6);
      if (minimum !== null && maximum !== null && minimum > maximum) {
        issues.push({ path: "maximum", code: "INVALID_RANGE", message: "Maximum cannot be less than minimum." });
      }
    } catch (error) {
      issues.push({ path: "minimum", code: "INVALID_DECIMAL", message: error instanceof Error ? error.message : "Numeric bound is invalid." });
    }
  }
  if (parameter.defaultValue !== null) {
    if (parameter.type === "text") {
      if (typeof parameter.defaultValue !== "string") {
        issues.push({ path: "defaultValue", code: "INVALID_DEFAULT", message: "Text defaults must be strings or null." });
      }
    } else if (numeric) {
      if (typeof parameter.defaultValue !== "string") {
        issues.push({ path: "defaultValue", code: "INVALID_DEFAULT", message: "Number defaults must use canonical decimal strings or null." });
      } else {
        try {
          const defaultValue = parseScaledDecimal(parameter.defaultValue, 6);
          if ((minimum !== null && defaultValue < minimum) || (maximum !== null && defaultValue > maximum)) {
            issues.push({ path: "defaultValue", code: "INVALID_DEFAULT", message: "Number default must be within the configured bounds." });
          }
        } catch (error) {
          issues.push({ path: "defaultValue", code: "INVALID_DEFAULT", message: error instanceof Error ? error.message : "Number default is invalid." });
        }
      }
    } else if (parameter.type === "dropdown" || parameter.type === "radio") {
      if (typeof parameter.defaultValue !== "string" || !parameter.allowedValues.includes(parameter.defaultValue)) {
        issues.push({ path: "defaultValue", code: "INVALID_DEFAULT", message: "Choice default must be one configured allowed value." });
      }
    } else if (parameter.type === "multi_select") {
      if (
        !Array.isArray(parameter.defaultValue) ||
        parameter.defaultValue.some(
          (value) =>
            typeof value !== "string" ||
            !parameter.allowedValues.includes(value)
        )
      ) {
        issues.push({ path: "defaultValue", code: "INVALID_DEFAULT", message: "Multi-select defaults must contain only configured allowed values." });
      }
    } else if (typeof parameter.defaultValue !== "boolean") {
      issues.push({ path: "defaultValue", code: "INVALID_DEFAULT", message: "Checkbox and boolean defaults must be booleans or null." });
    }
  }
  return issues;
}

const ALLOWED_SECTION_KEYS: Record<KnowledgeSectionKey, ReadonlySet<string>> = {
  design: new Set(["itemNature", "answers", "details", "discussedVendorId", "poApprovalChecklist"]),
  overview: new Set(["description", "uomId", "priorityId", "closurePriority", "applicableRoomCategories", "surfaceIds", "modeIds", "sectionApplicability", "clientVisible", "showByDefault", "selectionNeeded", "applicableTiers", "dimensionsMandatory"]),
  pricing: new Set(["tierConfigurations", "specifications", "brands", "technicalDescription", "qualityLevel", "internalVendorNotes", "priceEntries"]),
  "quantity-margin": new Set(["quantitySlabs", "slabRates", "gapBehavior", "startMarginBps", "bottomMarginBps", "pmcMarkupBps", "wastageBps", "previewInputs"]),
  scope: new Set(["modeIds", "surfaceIds", "exclusions"]),
  recommendations: new Set(["recommendations", "exclusions", "budgetAlterations"]),
  quality: new Set(["parameters"]),
  execution: new Set(["steps", "productivity"]),
  advanced: new Set(["tierConfigurations", "dependencies", "modeOverrides", "revisionLineage", "modeConfigurations", "modeDescription", "modeCalculation", "modeCalculations", "inHouseComponents", "inHouseUsage", "inHousePresetComponentIds", "pmcMarginBps", "pmcMinimumMarginBps", "subVendorMarginBps", "subVendorMinimumMarginBps"])
};

function inspectBoundedValue(
  value: unknown,
  path: string,
  depth: number,
  issues: KnowledgeValidationIssue[],
  finiteDecimalPaths?: ReadonlySet<string>
): void {
  if (depth > MAX_NESTING_DEPTH) {
    issues.push({ path, code: "TOO_DEEP", message: "Section payload nesting is too deep." });
    return;
  }
  if (typeof value === "string") {
    if (value.length > AI_ESTIMATOR_KNOWLEDGE_MAX_TEXT) {
      issues.push({ path, code: "TEXT_TOO_LONG", message: "Section text exceeds the supported length." });
    }
    return;
  }
  if (typeof value === "number" && !Number.isSafeInteger(value)
    && !(Number.isFinite(value) && finiteDecimalPaths?.has(path))) {
    issues.push({ path, code: "UNSAFE_NUMBER", message: "Section numeric values must be safe integers; decimals use strings." });
    return;
  }
  if (Array.isArray(value)) {
    if (value.length > AI_ESTIMATOR_KNOWLEDGE_MAX_ARRAY_ITEMS) {
      issues.push({ path, code: "TOO_MANY_ITEMS", message: "Section array exceeds the supported length." });
      return;
    }
    value.forEach((entry, index) => inspectBoundedValue(entry, `${path}.${index}`, depth + 1, issues, finiteDecimalPaths));
    return;
  }
  if (value !== null && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>);
    if (entries.length > MAX_OBJECT_KEYS) {
      issues.push({ path, code: "TOO_MANY_FIELDS", message: "Section object contains too many fields." });
      return;
    }
    entries.forEach(([key, entry]) => inspectBoundedValue(entry, `${path}.${key}`, depth + 1, issues, finiteDecimalPaths));
  }
}

/** The unchanged active-to-draft copy may retain only these two historical conditions. */
export function inheritedModeCopyIssues(payload: unknown): KnowledgeValidationIssue[] {
  return validateKnowledgeSectionPayload("advanced", payload)
    .filter(({ code }) => code !== "INVALID_LISNO_MARGIN_INCREMENT" && code !== "CONFLICTING_SCOPE_SELECTION");
}

export function preservedModeNamespaceIssues(payload: Record<string, unknown>, previous: Record<string, unknown>,
  editedTier: KnowledgeModeConfigurationScope): KnowledgeValidationIssue[] {
  return validateKnowledgeSectionPayload("advanced", payload).filter(issue => {
    if (issue.code !== "INVALID_LISNO_MARGIN_INCREMENT") return true;
    const match = /^payload\.tierConfigurations\.(default|premium|functional)\.payload(?:\.|$)/u.exec(issue.path);
    const issueTier = (match?.[1] ?? "signature") as KnowledgeModeConfigurationScope;
    return issueTier === editedTier || !isDeepStrictEqual(knowledgeModeTierPayload(previous, issueTier), knowledgeModeTierPayload(payload, issueTier));
  });
}

export function validateKnowledgeSectionPayload(
  sectionKey: KnowledgeSectionKey,
  payload: unknown
): KnowledgeValidationIssue[] {
  if (!AI_ESTIMATOR_KNOWLEDGE_SECTION_KEYS.includes(sectionKey)) {
    return [{ path: "sectionKey", code: "INVALID_SECTION", message: "Knowledge section is invalid." }];
  }
  if (payload === null || Array.isArray(payload) || typeof payload !== "object") {
    return [{ path: "payload", code: "INVALID_PAYLOAD", message: "Section payload must be an object." }];
  }
  const issues: KnowledgeValidationIssue[] = [];
  const record = payload as Record<string, unknown>;
  for (const key of Object.keys(record)) {
    if (!ALLOWED_SECTION_KEYS[sectionKey].has(key)) {
      issues.push({ path: `payload.${key}`, code: "UNKNOWN_FIELD", message: `Field ${key} is not valid for ${sectionKey}.` });
    }
  }
  const serialized = JSON.stringify(payload);
  if (Buffer.byteLength(serialized, "utf8") > MAX_SECTION_BYTES) {
    issues.push({ path: "payload", code: "PAYLOAD_TOO_LARGE", message: "Section payload exceeds 256 KiB." });
    return issues;
  }
  // Sampling percentages are measured fractions, not monetary amounts or BPS.
  // Permit decimals only for this exact quality field; its range is checked below.
  const finiteDecimalPaths = new Set<string>();
  if (sectionKey === "quality" && Array.isArray(record.parameters)) {
    record.parameters.forEach((row, index) => {
      if (row && typeof row === "object" && row.sampling?.method === "percentage") {
        finiteDecimalPaths.add(`payload.parameters.${index}.sampling.value`);
      }
    });
  }
  // Each namespace has the same depth limit; the combined document retains the byte bound.
  inspectBoundedValue(isKnowledgeModeSection(sectionKey) ? knowledgeModeTierPayload(record) : payload, "payload", 0, issues, finiteDecimalPaths);
  if (isKnowledgeModeSection(sectionKey) && Object.hasOwn(record, "tierConfigurations")) {
    const tiers = record.tierConfigurations;
    if (!tiers || typeof tiers !== "object" || Array.isArray(tiers)) {
      issues.push({ path: "payload.tierConfigurations", code: "INVALID_PAYLOAD", message: "Tier configurations must be an object." });
    } else for (const [tier, value] of Object.entries(tiers as Record<string, unknown>)) {
      const path = `payload.tierConfigurations.${tier}`;
      if (!ADDITIONAL_KNOWLEDGE_MODE_CONFIGURATION_SCOPES.some(known => known === tier)) {
        issues.push({ path, code: "UNKNOWN_FIELD", message: "Only default, Premium and Functional have separate stored configurations." });
        continue;
      }
      if (!value || typeof value !== "object" || Array.isArray(value)) {
        issues.push({ path, code: "INVALID_PAYLOAD", message: "A tier requires applicability and payload." }); continue;
      }
      const branch = value as Record<string, unknown>;
      for (const key of Object.keys(branch)) if (key !== "applicability" && key !== "payload") issues.push({ path: `${path}.${key}`, code: "UNKNOWN_FIELD", message: "Unknown tier configuration field." });
      if (!AI_ESTIMATOR_KNOWLEDGE_SECTION_APPLICABILITY.includes(branch.applicability as any)) issues.push({ path: `${path}.applicability`, code: "INVALID_APPLICABILITY", message: "Tier applicability is invalid." });
      const nested = branch.payload;
      if (nested && typeof nested === "object" && Object.hasOwn(nested, "tierConfigurations")) {
        issues.push({ path: `${path}.payload.tierConfigurations`, code: "UNKNOWN_FIELD", message: "Tier configurations cannot be nested." }); continue;
      }
      issues.push(...validateKnowledgeSectionPayload(sectionKey, nested).map(issue => ({ ...issue, path: `${path}.${issue.path}` })));
      if (sectionKey === "pricing" && nested && typeof nested === "object" && Array.isArray((nested as any).priceEntries) && (nested as any).priceEntries.length) issues.push({ path: `${path}.payload.priceEntries`, code: "SIGNATURE_ONLY", message: "Legacy budget entries are available only in Signature." });
    }
  }

  if (sectionKey === "pricing") {
    issues.push(...validatePricingPayload(record));
    if (record.priceEntries !== undefined) {
      issues.push(...validatePriceEntryCommands(record.priceEntries));
    }
  } else {
    issues.push(...validateNonPricingSectionPayload(sectionKey, record));
  }

  for (const [key, value] of Object.entries(record)) {
    if (typeof value === "string" && value.length > AI_ESTIMATOR_KNOWLEDGE_MAX_SHORT_TEXT && !["description", "technicalDescription", "internalVendorNotes", "modeDescription"].includes(key)) {
      issues.push({ path: `payload.${key}`, code: "TEXT_TOO_LONG", message: `${key} exceeds the supported short-text length.` });
    }
    // Configuration margins have optional, strictly bounded validation below.
    const separatelyValidatedMargin = sectionKey === "advanced" && ["pmcMarginBps", "pmcMinimumMarginBps", "subVendorMarginBps", "subVendorMinimumMarginBps"].includes(key);
    if (key.endsWith("Bps") && !separatelyValidatedMargin && (
      !Number.isSafeInteger(value) ||
      (value as number) < 0 ||
      (value as number) > AI_ESTIMATOR_KNOWLEDGE_BASIS_POINTS
    )) {
      issues.push({ path: `payload.${key}`, code: "INVALID_BPS", message: `${key} must be between 0 and 10000 integer basis points.` });
    }
    if (["startMarginBps", "bottomMarginBps"].includes(key) && typeof value === "number" && value >= AI_ESTIMATOR_KNOWLEDGE_BASIS_POINTS) {
      issues.push({ path: `payload.${key}`, code: "INVALID_MARGIN", message: "Margin must be less than 10000 basis points." });
    }
  }
  return issues;
}

function validatePricingPayload(
  record: Record<string, unknown>
): KnowledgeValidationIssue[] {
  const issues: KnowledgeValidationIssue[] = [];
  const brandIdCounts = pricingBrandIdCounts(record.brands);
  if ("specifications" in record) {
    validateSpecificationRows(record.specifications, brandIdCounts, issues);
  }
  if ("brands" in record) {
    validateNamedPricingRows(record.brands, "payload.brands", issues);
  }
  if ("technicalDescription" in record) {
    validateNullableText(
      record.technicalDescription,
      "payload.technicalDescription",
      issues,
      AI_ESTIMATOR_KNOWLEDGE_MAX_TEXT
    );
  }
  if ("qualityLevel" in record) {
    validateNullableText(
      record.qualityLevel,
      "payload.qualityLevel",
      issues,
      AI_ESTIMATOR_KNOWLEDGE_MAX_SHORT_TEXT
    );
  }
  if ("internalVendorNotes" in record) {
    validateNullableText(
      record.internalVendorNotes,
      "payload.internalVendorNotes",
      issues,
      AI_ESTIMATOR_KNOWLEDGE_MAX_TEXT
    );
  }
  return issues;
}

function pricingBrandIdCounts(value: unknown): ReadonlyMap<string, number> {
  const counts = new Map<string, number>();
  if (!Array.isArray(value)) return counts;
  value.forEach((candidate) => {
    if (candidate === null || Array.isArray(candidate) || typeof candidate !== "object") return;
    const brandId = (candidate as Record<string, unknown>).id;
    if (
      typeof brandId !== "string"
      || brandId.length === 0
      || brandId.length > 240
      || brandId !== brandId.trim()
    ) return;
    counts.set(brandId, (counts.get(brandId) ?? 0) + 1);
  });
  return counts;
}

function validateSpecificationRows(
  value: unknown,
  brandIdCounts: ReadonlyMap<string, number>,
  issues: KnowledgeValidationIssue[]
): void {
  const path = "payload.specifications";
  const rows = validateObjectArray(value, path, issues);
  if (
    Array.isArray(value) &&
    value.length > AI_ESTIMATOR_KNOWLEDGE_MAX_SPECIFICATION_FIELDS
  ) {
    issues.push({
      path,
      code: "TOO_MANY_SPECIFICATIONS",
      message: `Pricing supports at most ${AI_ESTIMATOR_KNOWLEDGE_MAX_SPECIFICATION_FIELDS} Specifications.`
    });
  }
  const ids = new Set<string>();
  const names = new Set<string>();
  rows.forEach((row, index) => {
    const rowPath = `${path}.${index}`;
    const isCanonical = ["type", "options", "value"].some((key) => key in row);
    validateExactRowKeys(
      row,
      isCanonical
        ? ["id", "name", "description", "brandId", "brandIds", "type", "options", "value", "technicalDetails"]
        : ["id", "name", "description", "brandId", "brandIds", "technicalDetails"],
      isCanonical
        ? ["id", "name", "type", "options", "value"]
        : ["id", "name"],
      rowPath,
      issues
    );
    validateNamedPricingRow(row, rowPath, ids, names, issues);
    if ("brandId" in row && "brandIds" in row) {
      issues.push({
        path: `${rowPath}.brandIds`,
        code: "INVALID_BRAND_ASSOCIATION",
        message: "Use one Brand association format, not both brandId and brandIds."
      });
    }
    if ("brandId" in row) {
      validateSpecificationBrandReference(row.brandId, `${rowPath}.brandId`, brandIdCounts, issues);
    }
    if ("brandIds" in row) {
      const brandPath = `${rowPath}.brandIds`;
      if (!Array.isArray(row.brandIds)) {
        issues.push(invalidTypeIssue(brandPath, "an array of stable Brand IDs"));
      } else {
        if (row.brandIds.length > AI_ESTIMATOR_KNOWLEDGE_MAX_ARRAY_ITEMS) {
          issues.push({
            path: brandPath,
            code: "TOO_MANY_BRANDS",
            message: `Select at most ${AI_ESTIMATOR_KNOWLEDGE_MAX_ARRAY_ITEMS} Brands.`
          });
        }
        const selectedIds = new Set<string>();
        row.brandIds.forEach((brandId, brandIndex) => {
          const idPath = `${brandPath}.${brandIndex}`;
          validateSpecificationBrandReference(brandId, idPath, brandIdCounts, issues);
          addUniqueString(brandId, selectedIds, idPath, "DUPLICATE_ID", issues);
        });
      }
    }
    if (isCanonical) {
      validateCanonicalSpecification(row, rowPath, issues);
    }
  });
}

function validateSpecificationBrandReference(
  brandId: unknown,
  path: string,
  brandIdCounts: ReadonlyMap<string, number>,
  issues: KnowledgeValidationIssue[]
): void {
  validatePricingBrandId(brandId, path, issues);
  if (
    typeof brandId === "string" &&
    brandId.length > 0 &&
    brandId.length <= 240 &&
    brandId === brandId.trim() &&
    brandIdCounts.get(brandId) !== 1
  ) {
    issues.push({
      path,
      code: "INVALID_REFERENCE",
      message: "Select a Brand configured in this Pricing section."
    });
  }
}

function validateNamedPricingRows(
  value: unknown,
  path: string,
  issues: KnowledgeValidationIssue[]
): void {
  const rows = validateObjectArray(value, path, issues);
  const ids = new Set<string>();
  const names = new Set<string>();
  rows.forEach((row, index) => {
    const rowPath = `${path}.${index}`;
    validateExactRowKeys(
      row,
      ["id", "name", "description"],
      ["id", "name"],
      rowPath,
      issues
    );
    validateNamedPricingRow(row, rowPath, ids, names, issues, true);
  });
}

function validateNamedPricingRow(
  row: Record<string, unknown>,
  path: string,
  ids: Set<string>,
  names: Set<string>,
  issues: KnowledgeValidationIssue[],
  requireTrimmedId = false
): void {
  if (requireTrimmedId) validatePricingBrandId(row.id, `${path}.id`, issues);
  else validateStableId(row.id, `${path}.id`, issues);
  validateText(
    row.name,
    `${path}.name`,
    issues,
    AI_ESTIMATOR_KNOWLEDGE_MAX_SHORT_TEXT
  );
  if ("description" in row) {
    validateNullableText(
      row.description,
      `${path}.description`,
      issues,
      AI_ESTIMATOR_KNOWLEDGE_MAX_TEXT
    );
  }
  addUniqueString(row.id, ids, `${path}.id`, "DUPLICATE_ID", issues);
  if (typeof row.name === "string" && row.name.trim().length > 0) {
    addUniqueString(
      normalizeKnowledgeIdentity(row.name),
      names,
      `${path}.name`,
      "DUPLICATE_NAME",
      issues
    );
  }
}

function validatePricingBrandId(
  value: unknown,
  path: string,
  issues: KnowledgeValidationIssue[]
): void {
  if (
    typeof value !== "string"
    || value.length === 0
    || value.length > 240
    || value !== value.trim()
  ) {
    issues.push({
      path,
      code: "INVALID_REFERENCE",
      message: "Brand references require a trimmed stable ID up to 240 characters."
    });
  }
}

function validateCanonicalSpecification(
  specification: Record<string, unknown>,
  path: string,
  issues: KnowledgeValidationIssue[]
): void {
  validateClosedEnum(
    specification.type,
    AI_ESTIMATOR_KNOWLEDGE_SPECIFICATION_FIELD_TYPES,
    `${path}.type`,
    issues
  );
  validateSpecificationOptionsAndValue(specification, path, issues);
}

function validateSpecificationOptionsAndValue(
  specification: Record<string, unknown>,
  path: string,
  issues: KnowledgeValidationIssue[]
): void {
  const optionsPath = `${path}.options`;
  const choiceType =
    specification.type === "radio" || specification.type === "dropdown";
  if (!Array.isArray(specification.options)) {
    issues.push(invalidTypeIssue(optionsPath, "an array of strings"));
  } else if (choiceType) {
    if (specification.options.length === 0) {
      issues.push(requiredIssue(optionsPath));
    }
    if (
      specification.options.length >
      AI_ESTIMATOR_KNOWLEDGE_MAX_SPECIFICATION_FIELD_OPTIONS
    ) {
      issues.push({
        path: optionsPath,
        code: "TOO_MANY_OPTIONS",
        message: `A Specification choice supports at most ${AI_ESTIMATOR_KNOWLEDGE_MAX_SPECIFICATION_FIELD_OPTIONS} options.`
      });
    }
    const normalizedOptions = new Set<string>();
    specification.options.forEach((option, optionIndex) => {
      const optionPath = `${optionsPath}.${optionIndex}`;
      validateText(
        option,
        optionPath,
        issues,
        AI_ESTIMATOR_KNOWLEDGE_MAX_SHORT_TEXT
      );
      if (typeof option !== "string" || option.trim().length === 0) return;
      if (option !== option.trim()) {
        issues.push({
          path: optionPath,
          code: "OPTION_NOT_TRIMMED",
          message: "Specification options must not have surrounding whitespace."
        });
      }
      addUniqueString(
        normalizeKnowledgeIdentity(option),
        normalizedOptions,
        optionPath,
        "DUPLICATE_OPTION",
        issues
      );
    });
  } else if (specification.options.length > 0) {
    issues.push(irrelevantFieldIssue(optionsPath));
  }

  const valuePath = `${path}.value`;
  if (
    !AI_ESTIMATOR_KNOWLEDGE_SPECIFICATION_FIELD_TYPES.includes(
      specification.type as never
    )
  ) {
    return;
  }
  switch (specification.type) {
    case "text":
    case "textarea":
      if (
        specification.value !== null &&
        (
          typeof specification.value !== "string" ||
          specification.value.length > AI_ESTIMATOR_KNOWLEDGE_MAX_TEXT
        )
      ) {
        issues.push(
          invalidTypeIssue(
            valuePath,
            `a string up to ${AI_ESTIMATOR_KNOWLEDGE_MAX_TEXT} characters or null`
          )
        );
      }
      break;
    case "number":
      validateNullableCanonicalDecimal(specification.value, valuePath, issues);
      break;
    case "radio":
    case "dropdown":
      if (
        specification.value !== null &&
        (
          typeof specification.value !== "string" ||
          !Array.isArray(specification.options) ||
          !specification.options.includes(specification.value)
        )
      ) {
        issues.push({
          path: valuePath,
          code: "INVALID_CHOICE",
          message: "A Specification choice value must be null or one of its configured options."
        });
      }
      break;
    case "checkbox":
      validateBoolean(specification.value, valuePath, issues);
      break;
  }
}

function validateNonPricingSectionPayload(
  sectionKey: Exclude<KnowledgeSectionKey, "pricing">,
  record: Record<string, unknown>
): KnowledgeValidationIssue[] {
  switch (sectionKey) {
    case "design":
      return validateDesignRules(record);
    case "overview":
      return validateOverviewPayload(record);
    case "quantity-margin":
      return validateQuantityMarginPayload(record);
    case "scope":
      return validateScopePayload(record);
    case "recommendations":
      return validateRecommendationsPayload(record);
    case "quality":
      return validateQualityPayload(record);
    case "execution":
      return validateExecutionPayload(record);
    case "advanced":
      return validateAdvancedPayload(record);
  }
}

function validateOverviewPayload(
  record: Record<string, unknown>
): KnowledgeValidationIssue[] {
  const issues: KnowledgeValidationIssue[] = [];
  if ("applicableRoomCategories" in record) {
    const categories = record.applicableRoomCategories;
    if (!Array.isArray(categories) || categories.length > ROOM_CATEGORIES.length ||
      !categories.every(isRoomCategoryId) || new Set(categories).size !== categories.length) {
      issues.push({ path: "payload.applicableRoomCategories", code: "INVALID_ROOM_CATEGORIES",
        message: "Select each applicable room or place from the list only once." });
    }
  }
  if ("applicableTiers" in record) {
    if (!Array.isArray(record.applicableTiers) || record.applicableTiers.length > 3 || record.applicableTiers.some(tier => !isKnowledgeModeTier(tier)) || new Set(record.applicableTiers).size !== record.applicableTiers.length) {
      issues.push({ path: "payload.applicableTiers", code: "INVALID_MODE_TIERS", message: "Select unique Signature, Premium or Functional tiers." });
    }
  }
  if ("dimensionsMandatory" in record) validateBoolean(record.dimensionsMandatory, "payload.dimensionsMandatory", issues);
  if ("closurePriority" in record) {
    validateClosedEnum(record.closurePriority, ["P1", "P2", "P3"], "payload.closurePriority", issues);
  }
  if ("showByDefault" in record) validateBoolean(record.showByDefault, "payload.showByDefault", issues);
  if ("selectionNeeded" in record) validateBoolean(record.selectionNeeded, "payload.selectionNeeded", issues);
  if ("clientVisible" in record) {
    validateBoolean(record.clientVisible, "payload.clientVisible", issues);
  }
  if ("description" in record) {
    validateNullableText(record.description, "payload.description", issues, AI_ESTIMATOR_KNOWLEDGE_MAX_TEXT);
  }
  if ("uomId" in record) {
    validateNullableStableId(record.uomId, "payload.uomId", issues);
  }
  if ("priorityId" in record) {
    validateNullableStableId(record.priorityId, "payload.priorityId", issues);
  }
  if ("surfaceIds" in record) {
    validateStableIdArray(record.surfaceIds, "payload.surfaceIds", issues);
  }
  if ("modeIds" in record) {
    validateStableIdArray(record.modeIds, "payload.modeIds", issues);
  }
  if ("sectionApplicability" in record) {
    const rows = validateObjectArray(
      record.sectionApplicability,
      "payload.sectionApplicability",
      issues
    );
    const ids = new Set<string>();
    const sectionKeys = new Set<string>();
    rows.forEach((row, index) => {
      const path = `payload.sectionApplicability.${index}`;
      validateExactRowKeys(
        row,
        ["id", "sectionKey", "applicability"],
        ["id", "sectionKey", "applicability"],
        path,
        issues
      );
      validateStableId(row.id, `${path}.id`, issues);
      validateClosedEnum(
        row.sectionKey,
        AI_ESTIMATOR_KNOWLEDGE_SECTION_KEYS,
        `${path}.sectionKey`,
        issues
      );
      validateClosedEnum(
        row.applicability,
        AI_ESTIMATOR_KNOWLEDGE_SECTION_APPLICABILITY,
        `${path}.applicability`,
        issues
      );
      addUniqueString(row.id, ids, `${path}.id`, "DUPLICATE_ID", issues);
      addUniqueString(
        row.sectionKey,
        sectionKeys,
        `${path}.sectionKey`,
        "DUPLICATE_SECTION",
        issues
      );
    });
  }
  return issues;
}

function validateQuantityMarginPayload(
  record: Record<string, unknown>
): KnowledgeValidationIssue[] {
  const issues: KnowledgeValidationIssue[] = [];
  if ("gapBehavior" in record) {
    validateClosedEnum(
      record.gapBehavior,
      AI_ESTIMATOR_KNOWLEDGE_QUANTITY_GAP_BEHAVIORS,
      "payload.gapBehavior",
      issues
    );
  }
  if ("quantitySlabs" in record) {
    const rows = validateObjectArray(
      record.quantitySlabs,
      "payload.quantitySlabs",
      issues
    );
    const validSlabs: KnowledgeQuantitySlab[] = [];
    rows.forEach((row, index) => {
      const path = `payload.quantitySlabs.${index}`;
      const issueCount = issues.length;
      validateExactRowKeys(
        row,
        ["id", "minimumQuantity", "maximumQuantity", "adjustmentBps"],
        ["id", "minimumQuantity", "maximumQuantity", "adjustmentBps"],
        path,
        issues
      );
      validateStableId(row.id, `${path}.id`, issues);
      validateCanonicalDecimal(row.minimumQuantity, `${path}.minimumQuantity`, issues);
      validateNullableCanonicalDecimal(row.maximumQuantity, `${path}.maximumQuantity`, issues);
      validateInteger(
        row.adjustmentBps,
        `${path}.adjustmentBps`,
        issues,
        0,
        AI_ESTIMATOR_KNOWLEDGE_BASIS_POINTS
      );
      if (issues.length === issueCount) {
        validSlabs.push(row as unknown as KnowledgeQuantitySlab);
      }
    });
    if (rows.length > 0 && !("gapBehavior" in record)) {
      issues.push(requiredIssue("payload.gapBehavior"));
    } else if (rows.length > 0 &&
      AI_ESTIMATOR_KNOWLEDGE_QUANTITY_GAP_BEHAVIORS.includes(
        record.gapBehavior as never
      ) &&
      validSlabs.length === rows.length
    ) {
      issues.push(
        ...validateQuantitySlabs({
          slabs: validSlabs,
          decimalScale: 6,
          gapBehavior: record.gapBehavior as KnowledgeQuantityGapBehavior
        }).map((issue) => ({
          ...issue,
          path: issue.path.replace(/^slabs/u, "payload.quantitySlabs")
        }))
      );
    }
  }
  if ("slabRates" in record) {
    validateSlabRates(record.slabRates, issues);
  }
  if ("previewInputs" in record) {
    validatePreviewInputs(record.previewInputs, issues);
  }
  return issues;
}

function validateSlabRates(
  value: unknown,
  issues: KnowledgeValidationIssue[]
): void {
  const path = "payload.slabRates";
  const rows = validateObjectArray(value, path, issues);
  const ids = new Set<string>();
  const tuples = new Set<string>();
  rows.forEach((row, index) => {
    const rowPath = `${path}.${index}`;
    validateExactRowKeys(
      row,
      ["id", "specificationId", "uomId", "quantity", "unitRatePaise"],
      ["id", "specificationId", "uomId", "quantity", "unitRatePaise"],
      rowPath,
      issues
    );
    validateStableId(row.id, `${rowPath}.id`, issues);
    validateStableId(row.specificationId, `${rowPath}.specificationId`, issues);
    validateStableId(row.uomId, `${rowPath}.uomId`, issues);
    const quantity = validatePositiveCanonicalDecimal(
      row.quantity,
      `${rowPath}.quantity`,
      issues
    );
    validateInteger(
      row.unitRatePaise,
      `${rowPath}.unitRatePaise`,
      issues,
      0,
      AI_ESTIMATOR_KNOWLEDGE_MAX_MONEY_PAISE
    );
    addUniqueString(row.id, ids, `${rowPath}.id`, "DUPLICATE_ID", issues);
    if (
      typeof row.specificationId === "string" &&
      row.specificationId.length > 0 &&
      typeof row.uomId === "string" &&
      row.uomId.length > 0 &&
      quantity !== null
    ) {
      addUniqueString(
        `${row.specificationId}\u0000${row.uomId}\u0000${quantity.toString()}`,
        tuples,
        `${rowPath}.quantity`,
        "DUPLICATE_SLAB_RATE",
        issues
      );
    }
  });
}

function validatePreviewInputs(
  value: unknown,
  issues: KnowledgeValidationIssue[]
): void {
  if (value === null) return;
  const path = "payload.previewInputs";
  const row = validateObject(value, path, issues);
  if (!row) return;
  validateExactRowKeys(
    row,
    [
      "priceVersionId",
      "taxVersionId",
      "unitRatePaise",
      "quantityAdjustmentBps",
      "quantity",
      "quantityScale",
      "wastageBps",
      "taxRateBps",
      "taxTreatment",
      "startMarginBps",
      "bottomMarginBps",
      "pmcMarkupBps",
      "duration"
    ],
    ["quantityScale"],
    path,
    issues
  );
  for (const key of ["priceVersionId", "taxVersionId"] as const) {
    if (key in row) validateNullableStableId(row[key], `${path}.${key}`, issues);
  }
  if ("unitRatePaise" in row && row.unitRatePaise !== null) {
    validateInteger(
      row.unitRatePaise,
      `${path}.unitRatePaise`,
      issues,
      0,
      AI_ESTIMATOR_KNOWLEDGE_MAX_MONEY_PAISE
    );
  }
  if ("quantity" in row) {
    validateNullableCanonicalDecimal(row.quantity, `${path}.quantity`, issues);
  }
  validateInteger(row.quantityScale, `${path}.quantityScale`, issues, 0, 18);
  for (const key of [
    "quantityAdjustmentBps",
    "wastageBps",
    "taxRateBps",
    "pmcMarkupBps"
  ] as const) {
    if (key in row && row[key] !== null) {
      validateInteger(
        row[key],
        `${path}.${key}`,
        issues,
        0,
        AI_ESTIMATOR_KNOWLEDGE_BASIS_POINTS
      );
    }
  }
  for (const key of ["startMarginBps", "bottomMarginBps"] as const) {
    if (key in row && row[key] !== null) {
      validateInteger(
        row[key],
        `${path}.${key}`,
        issues,
        0,
        AI_ESTIMATOR_KNOWLEDGE_BASIS_POINTS - 1
      );
    }
  }
  if ("taxTreatment" in row && row.taxTreatment !== null) {
    validateClosedEnum(
      row.taxTreatment,
      AI_ESTIMATOR_KNOWLEDGE_TAX_TREATMENTS,
      `${path}.taxTreatment`,
      issues
    );
  }
  if ("duration" in row && row.duration !== null) {
    validatePreviewDuration(row.duration, `${path}.duration`, issues);
  }
}

function validatePreviewDuration(
  value: unknown,
  path: string,
  issues: KnowledgeValidationIssue[]
): void {
  const row = validateObject(value, path, issues);
  if (!row) return;
  validateExactRowKeys(
    row,
    ["productivity", "productivityScale", "unit", "minimum", "maximum"],
    ["productivity", "productivityScale", "unit"],
    path,
    issues
  );
  validatePositiveCanonicalDecimal(row.productivity, `${path}.productivity`, issues);
  validateInteger(row.productivityScale, `${path}.productivityScale`, issues, 0, 18);
  validateClosedEnum(
    row.unit,
    AI_ESTIMATOR_KNOWLEDGE_DURATION_UNITS,
    `${path}.unit`,
    issues
  );
  const minimum = "minimum" in row
    ? validateNullableCanonicalDecimal(row.minimum, `${path}.minimum`, issues)
    : null;
  const maximum = "maximum" in row
    ? validateNullableCanonicalDecimal(row.maximum, `${path}.maximum`, issues)
    : null;
  if (minimum !== null && maximum !== null && minimum > maximum) {
    issues.push(invalidRangeIssue(`${path}.maximum`));
  }
}

function validateScopePayload(
  record: Record<string, unknown>
): KnowledgeValidationIssue[] {
  const issues: KnowledgeValidationIssue[] = [];
  if ("modeIds" in record) {
    validateStableIdArray(record.modeIds, "payload.modeIds", issues);
  }
  if ("surfaceIds" in record) {
    validateStableIdArray(record.surfaceIds, "payload.surfaceIds", issues);
  }
  if ("exclusions" in record) {
    validateRelationshipRows(
      record.exclusions,
      "payload.exclusions",
      issues,
      false
    );
  }
  return issues;
}

function validateRecommendationsPayload(
  record: Record<string, unknown>
): KnowledgeValidationIssue[] {
  const issues: KnowledgeValidationIssue[] = [];
  if ("budgetAlterations" in record) validateBudgetAlterations(record.budgetAlterations, issues);
  /* Recommendations and Exclusions are authored as free text beside the Main
     Line they belong to. The Basket is the item's own, so neither row selects
     one, and neither participates in the relationship graph. */
  if ("exclusions" in record) {
    validateNamedRows(record.exclusions, "payload.exclusions", issues, false);
  }
  if (!("recommendations" in record)) return issues;
  const rows = validateObjectArray(
    record.recommendations,
    "payload.recommendations",
    issues
  );
  const ids = new Set<string>();
  rows.forEach((row, index) => {
    const path = `payload.recommendations.${index}`;
    validateExactRowKeys(
      row,
      ["id", "name", "priorityId", "reason", "dependency", "active"],
      ["id", "name", "priorityId", "dependency", "active"],
      path,
      issues
    );
    validateStableId(row.id, `${path}.id`, issues);
    validateText(row.name, `${path}.name`, issues, AI_ESTIMATOR_KNOWLEDGE_MAX_SHORT_TEXT);
    validateStableId(row.priorityId, `${path}.priorityId`, issues);
    /* Reason is optional context for the estimator. The editor drops the key
       when it is blank, so absent and null both have to pass. */
    if ("reason" in row) {
      validateNullableText(row.reason, `${path}.reason`, issues, AI_ESTIMATOR_KNOWLEDGE_MAX_TEXT);
    }
    validateBoolean(row.dependency, `${path}.dependency`, issues);
    validateBoolean(row.active, `${path}.active`, issues);
    addUniqueString(row.id, ids, `${path}.id`, "DUPLICATE_ID", issues);
  });
  return issues;
}

function validateBudgetAlterations(value: unknown, issues: KnowledgeValidationIssue[]): void {
  const rows = validateObjectArray(value, "payload.budgetAlterations", issues);
  if (rows.length > 100) issues.push({ path: "payload.budgetAlterations", code: "TOO_MANY_ITEMS", message: "Use at most 100 budget alteration rules." });
  const ids = new Set<string>();
  const targets = new Set<string>();
  rows.forEach((row, index) => {
    const path = `payload.budgetAlterations.${index}`;
    const keys = ["id", "trigger", "action", "requirement", "targetKind", "targetType", "targetBasketId", "targetSubBasketId", "targetMainLineId", "reason", "active"];
    const normalizedTarget = normalizeKnowledgeBudgetAlterationTarget(row);
    const requiredKeys = normalizedTarget?.targetKind === "sub_basket" ? keys : keys.filter((key) => key !== "targetKind");
    validateExactRowKeys(row, keys, requiredKeys, path, issues);
    validateStableId(row.id, `${path}.id`, issues);
    addUniqueString(row.id, ids, `${path}.id`, "DUPLICATE_ID", issues);
    validateClosedEnum(row.trigger, ["added", "removed"], `${path}.trigger`, issues);
    validateClosedEnum(row.action, ["add", "remove"], `${path}.action`, issues);
    validateClosedEnum(row.requirement, ["must", "can"], `${path}.requirement`, issues);
    if ("targetKind" in row) {
      validateClosedEnum(row.targetKind, ["main_line", "sub_basket"], `${path}.targetKind`, issues);
    }
    validateStableId(row.targetBasketId, `${path}.targetBasketId`, issues);
    validateText(row.reason, `${path}.reason`, issues, AI_ESTIMATOR_KNOWLEDGE_MAX_TEXT);
    validateBoolean(row.active, `${path}.active`, issues);
    if (normalizedTarget?.targetKind === "sub_basket") {
      validateStableId(row.targetSubBasketId, `${path}.targetSubBasketId`, issues);
      if (row.targetType !== null) issues.push({ path: `${path}.targetType`, code: "INVALID_NULL", message: "Whole Sub-Basket targets require targetType to be null." });
      if (row.targetMainLineId !== null) issues.push({ path: `${path}.targetMainLineId`, code: "INVALID_NULL", message: "Whole Sub-Basket targets require targetMainLineId to be null." });
    } else {
      validateClosedEnum(row.targetType, ["catalog", "temporary"], `${path}.targetType`, issues);
      validateNullableStableId(row.targetSubBasketId, `${path}.targetSubBasketId`, issues);
      validateStableId(row.targetMainLineId, `${path}.targetMainLineId`, issues);
    }
    if (row.active === false) return;
    if (!normalizedTarget || typeof normalizedTarget.targetId !== "string") return;
    const targetKey = JSON.stringify([row.trigger, normalizedTarget.targetKind, normalizedTarget.targetId]);
    if (targets.has(targetKey)) issues.push({ path, code: "DUPLICATE_RULE", message: "Use one active rule per target and trigger; combine its explanation instead of adding conflicting actions." });
    targets.add(targetKey);
  });
}

function validateQualityPayload(
  record: Record<string, unknown>
): KnowledgeValidationIssue[] {
  const issues: KnowledgeValidationIssue[] = [];
  if (!("parameters" in record)) return issues;
  const rows = validateObjectArray(record.parameters, "payload.parameters", issues);
  const ids = new Set<string>();
  rows.forEach((row, index) => {
    const path = `payload.parameters.${index}`;
    /* Only identity and type are always meaningful. The rest describe one shape
       of parameter each, so a radio carries no numeric bounds and a text field
       carries no allowed values; absent reads as unset, not as invalid. */
    validateExactRowKeys(
      row,
      [
        "id",
        "type",
        "label",
        "unit",
        "allowedValues",
        "minimum",
        "maximum",
        "defaultValue",
        "required",
        "category",
        "active",
        "instructions", "acceptanceCriteria", "stage", "checkMethod", "severity",
        "responsibleRole", "failureAction", "sampling", "evidence"
      ],
      ["id", "type", "label"],
      path,
      issues
    );
    validateStableId(row.id, `${path}.id`, issues);
    validateClosedEnum(
      row.type,
      AI_ESTIMATOR_KNOWLEDGE_QUALITY_PARAMETER_TYPES,
      `${path}.type`,
      issues
    );
    validateText(row.label, `${path}.label`, issues, AI_ESTIMATOR_KNOWLEDGE_MAX_SHORT_TEXT);
    if ("unit" in row) {
      validateNullableText(row.unit, `${path}.unit`, issues, AI_ESTIMATOR_KNOWLEDGE_MAX_SHORT_TEXT);
    }
    if ("allowedValues" in row) {
      validateStringArray(row.allowedValues, `${path}.allowedValues`, issues);
    }
    if ("minimum" in row) {
      validateNullableCanonicalDecimal(row.minimum, `${path}.minimum`, issues);
    }
    if ("maximum" in row) {
      validateNullableCanonicalDecimal(row.maximum, `${path}.maximum`, issues);
    }
    if ("required" in row) validateBoolean(row.required, `${path}.required`, issues);
    if ("category" in row) {
      validateNullableText(row.category, `${path}.category`, issues, AI_ESTIMATOR_KNOWLEDGE_MAX_SHORT_TEXT);
    }
    if ("active" in row) validateBoolean(row.active, `${path}.active`, issues);
    validateQualityInspection(row, path, issues);
    addUniqueString(row.id, ids, `${path}.id`, "DUPLICATE_ID", issues);
    const parameter = completeQualityParameter(row);
    if (parameter) {
      issues.push(
        ...validateQualityParameter(parameter).map(
          (issue) => ({ ...issue, path: `${path}.${issue.path}` })
        )
      );
    }
  });
  return issues;
}

function validateQualityInspection(row: Record<string, unknown>, path: string, issues: KnowledgeValidationIssue[]) {
  for (const key of ["instructions", "acceptanceCriteria", "failureAction"] as const) {
    if (key in row) validateNullableText(row[key], `${path}.${key}`, issues, AI_ESTIMATOR_KNOWLEDGE_MAX_TEXT);
  }
  for (const key of ["stage", "responsibleRole"] as const) {
    if (key in row) validateNullableText(row[key], `${path}.${key}`, issues, AI_ESTIMATOR_KNOWLEDGE_MAX_SHORT_TEXT);
  }
  if (row.checkMethod !== undefined && row.checkMethod !== null) validateClosedEnum(row.checkMethod, ["visual", "measurement", "functional_test", "document_review"], `${path}.checkMethod`, issues);
  if (row.severity !== undefined && row.severity !== null) validateClosedEnum(row.severity, ["critical", "major", "minor"], `${path}.severity`, issues);
  if (row.sampling !== undefined && row.sampling !== null) {
    const sampling = row.sampling;
    const p = `${path}.sampling`;
    if (typeof sampling !== "object" || Array.isArray(sampling)) {
      issues.push({ path: p, code: "INVALID_TYPE", message: "Sampling must be an object or null." });
    } else {
      const sample = sampling as Record<string, unknown>;
      validateExactRowKeys(sample, ["method", "value", "unit"], ["method", "unit"], p, issues);
      validateClosedEnum(sample.method, ["all", "percentage", "fixed_count"], `${p}.method`, issues);
      validateText(sample.unit, `${p}.unit`, issues, AI_ESTIMATOR_KNOWLEDGE_MAX_SHORT_TEXT);
      if (sample.method === "percentage" && (typeof sample.value !== "number" || !Number.isFinite(sample.value) || sample.value <= 0 || sample.value > 100)) {
        issues.push({ path: `${p}.value`, code: "INVALID_RANGE", message: "Sample percentage must be greater than 0 and at most 100." });
      }
      if (sample.method === "fixed_count" && (typeof sample.value !== "number" || !Number.isSafeInteger(sample.value) || sample.value < 1 || sample.value > 1000000)) {
        issues.push({ path: `${p}.value`, code: "INVALID_RANGE", message: "Sample count must be a whole number from 1 to 1,000,000." });
      }
      if (sample.method === "all" && sample.value !== undefined && sample.value !== null) {
        issues.push({ path: `${p}.value`, code: "IRRELEVANT_FIELD", message: "All units does not use a sample value." });
      }
    }
  }
  if (row.evidence !== undefined && row.evidence !== null) {
    const evidence = row.evidence;
    const p = `${path}.evidence`;
    if (typeof evidence !== "object" || Array.isArray(evidence)) {
      issues.push({ path: p, code: "INVALID_TYPE", message: "Evidence must be an object or null." });
    } else {
      const entry = evidence as Record<string, unknown>;
      validateExactRowKeys(entry, ["photos", "documents", "video", "minPhotosPerSample", "instructions"], ["photos", "documents", "video"], p, issues);
      for (const key of ["photos", "documents", "video"]) validateBoolean(entry[key], `${p}.${key}`, issues);
      if (entry.photos === true && (typeof entry.minPhotosPerSample !== "number" || !Number.isSafeInteger(entry.minPhotosPerSample) || entry.minPhotosPerSample < 1 || entry.minPhotosPerSample > 100)) {
        issues.push({ path: `${p}.minPhotosPerSample`, code: "INVALID_RANGE", message: "Enter 1 to 100 photos per sampled unit." });
      }
      if (entry.photos !== true && entry.minPhotosPerSample !== undefined && entry.minPhotosPerSample !== null) {
        issues.push({ path: `${p}.minPhotosPerSample`, code: "IRRELEVANT_FIELD", message: "Photo count requires photo evidence." });
      }
      if ("instructions" in entry) validateNullableText(entry.instructions, `${p}.instructions`, issues, AI_ESTIMATOR_KNOWLEDGE_MAX_TEXT);
    }
  }
}

/**
 * Fills the shape-specific fields an author never set, so the type-aware rules
 * below still run on a row that only carries the fields its own type uses.
 * Returns null when the row is too malformed to judge, because the per-field
 * checks above have already reported why.
 */
function completeQualityParameter(
  row: Record<string, unknown>
): KnowledgeQualityParameter | null {
  const optional = (value: unknown) =>
    value === undefined || value === null || typeof value === "string";
  if (
    typeof row.id !== "string" ||
    typeof row.type !== "string" ||
    !AI_ESTIMATOR_KNOWLEDGE_QUALITY_PARAMETER_TYPES.includes(row.type as never) ||
    typeof row.label !== "string" ||
    !optional(row.unit) ||
    !optional(row.minimum) ||
    !optional(row.maximum) ||
    !optional(row.category) ||
    (row.allowedValues !== undefined && (
      !Array.isArray(row.allowedValues) ||
      !row.allowedValues.every((value) => typeof value === "string")
    )) ||
    (row.required !== undefined && typeof row.required !== "boolean") ||
    (row.active !== undefined && typeof row.active !== "boolean")
  ) return null;
  return {
    ...row,
    unit: row.unit ?? null,
    allowedValues: row.allowedValues ?? [],
    minimum: row.minimum ?? null,
    maximum: row.maximum ?? null,
    defaultValue: row.defaultValue ?? null,
    required: row.required ?? false,
    category: row.category ?? null,
    active: row.active ?? true
  } as unknown as KnowledgeQualityParameter;
}

function validateExecutionPayload(
  record: Record<string, unknown>
): KnowledgeValidationIssue[] {
  const issues: KnowledgeValidationIssue[] = [];
  if ("steps" in record) {
    const rows = validateObjectArray(record.steps, "payload.steps", issues);
    const ids = new Set<string>();
    const orders = new Set<number>();
    const validRows: Record<string, unknown>[] = [];
    rows.forEach((row, index) => {
      const path = `payload.steps.${index}`;
      const issueCount = issues.length;
      validateExactRowKeys(
        row,
        [
          "id",
          "order",
          "name",
          "description",
          "durationValue",
          "durationUnit",
          "crewSize",
          "skillType",
          "mandatory",
          "parallelizable",
          "active",
          "dependencyStepIds"
        ],
        [
          "id",
          "order",
          "name",
          "description",
          "durationValue",
          "durationUnit",
          "crewSize",
          "skillType",
          "mandatory",
          "parallelizable",
          "active",
          "dependencyStepIds"
        ],
        path,
        issues
      );
      validateStableId(row.id, `${path}.id`, issues);
      validateInteger(row.order, `${path}.order`, issues, 0, Number.MAX_SAFE_INTEGER);
      validateText(row.name, `${path}.name`, issues, AI_ESTIMATOR_KNOWLEDGE_MAX_SHORT_TEXT);
      validateNullableText(row.description, `${path}.description`, issues, AI_ESTIMATOR_KNOWLEDGE_MAX_TEXT);
      validateNullableCanonicalDecimal(row.durationValue, `${path}.durationValue`, issues);
      if (row.durationUnit !== null) {
        validateClosedEnum(
          row.durationUnit,
          AI_ESTIMATOR_KNOWLEDGE_DURATION_UNITS,
          `${path}.durationUnit`,
          issues
        );
      }
      if ((row.durationValue === null) !== (row.durationUnit === null)) {
        issues.push({
          path: `${path}.durationUnit`,
          code: "COUPLED_FIELDS",
          message: "Duration value and unit must both be configured or both be null."
        });
      }
      if (row.crewSize !== null) {
        validateInteger(row.crewSize, `${path}.crewSize`, issues, 1, Number.MAX_SAFE_INTEGER);
      }
      validateNullableText(row.skillType, `${path}.skillType`, issues, AI_ESTIMATOR_KNOWLEDGE_MAX_SHORT_TEXT);
      validateBoolean(row.mandatory, `${path}.mandatory`, issues);
      validateBoolean(row.parallelizable, `${path}.parallelizable`, issues);
      validateBoolean(row.active, `${path}.active`, issues);
      validateStableIdArray(row.dependencyStepIds, `${path}.dependencyStepIds`, issues);
      addUniqueString(row.id, ids, `${path}.id`, "DUPLICATE_ID", issues);
      if (typeof row.order === "number" && Number.isSafeInteger(row.order)) {
        if (orders.has(row.order)) {
          issues.push({
            path: `${path}.order`,
            code: "DUPLICATE_ORDER",
            message: "Execution step order values must be unique."
          });
        }
        orders.add(row.order);
      }
      if (issues.length === issueCount) validRows.push(row);
    });
    if (validRows.length === rows.length) {
      const nodeIds = validRows.map((row) => String(row.id));
      const edges = validRows.flatMap((row) =>
        (row.dependencyStepIds as string[]).map((dependencyStepId) => ({
          fromId: dependencyStepId,
          toId: String(row.id)
        }))
      );
      issues.push(
        ...validateAcyclicGraph(nodeIds, edges).map((issue) => ({
          ...issue,
          path: issue.path === "edges"
            ? "payload.steps"
            : issue.path.replace(/^edges/u, "payload.steps.dependencies")
        }))
      );
    }
  }
  if ("productivity" in record && record.productivity !== null) {
    validateProductivityRows(record.productivity, issues);
  }
  return issues;
}

function validateProductivityRows(
  value: unknown,
  issues: KnowledgeValidationIssue[]
): void {
  const rows = validateObjectArray(value, "payload.productivity", issues);
  const ids = new Set<string>();
  rows.forEach((row, index) => {
    const path = `payload.productivity.${index}`;
    validateExactRowKeys(
      row,
      [
        "id",
        "value",
        "uomId",
        "crewSize",
        "skillType",
        "minimumDuration",
        "maximumDuration",
        "durationUnit",
        "active"
      ],
      [
        "id",
        "value",
        "uomId",
        "crewSize",
        "skillType",
        "minimumDuration",
        "maximumDuration",
        "durationUnit",
        "active"
      ],
      path,
      issues
    );
    validateStableId(row.id, `${path}.id`, issues);
    validatePositiveCanonicalDecimal(row.value, `${path}.value`, issues);
    validateStableId(row.uomId, `${path}.uomId`, issues);
    if (row.crewSize !== null) {
      validateInteger(row.crewSize, `${path}.crewSize`, issues, 1, Number.MAX_SAFE_INTEGER);
    }
    validateNullableText(row.skillType, `${path}.skillType`, issues, AI_ESTIMATOR_KNOWLEDGE_MAX_SHORT_TEXT);
    const minimum = validateNullableCanonicalDecimal(
      row.minimumDuration,
      `${path}.minimumDuration`,
      issues
    );
    const maximum = validateNullableCanonicalDecimal(
      row.maximumDuration,
      `${path}.maximumDuration`,
      issues
    );
    if (minimum !== null && maximum !== null && minimum > maximum) {
      issues.push(invalidRangeIssue(`${path}.maximumDuration`));
    }
    validateClosedEnum(
      row.durationUnit,
      AI_ESTIMATOR_KNOWLEDGE_DURATION_UNITS,
      `${path}.durationUnit`,
      issues
    );
    validateBoolean(row.active, `${path}.active`, issues);
    addUniqueString(row.id, ids, `${path}.id`, "DUPLICATE_ID", issues);
  });
}

/** A margin adjustment can repair the percentages only after the saved cost itself is usable. */
export function inHouseCostProblem(value: unknown): { excluded?: string; blocked?: string } {
  if (value === null || value === undefined) return { excluded: "Configure both Labour and Material costs." };
  if (typeof value !== "object" || Array.isArray(value)) return { blocked: "Invalid saved In-house cost settings." };
  const cost = value as Record<string, unknown>;
  if (cost.baseRatePaise == null || cost.lowQuantityLimit == null) {
    return { excluded: "The In-house cost needs a saved base rate and low-quantity limit." };
  }
  const issues: KnowledgeValidationIssue[] = [];
  validateModeCalculationSettings({ ...cost, minimumMarkupBps: 0, startingMarkupBps: 0 }, "cost", issues, { grossMargin: true });
  return issues.length ? { blocked: `Invalid saved In-house cost settings. ${issues[0]!.message}` } : {};
}

function validateModeCalculationSettings(
  row: unknown,
  path: string,
  issues: KnowledgeValidationIssue[],
  options: { readonly grossMargin?: boolean } = {}
): void {
  if (row === null) return;
  if (!row || typeof row !== "object" || Array.isArray(row)) {
    issues.push(invalidTypeIssue(path, "a calculation settings object or null"));
    return;
  }
  const settings = row as Record<string, unknown>;
  const keys = ["baseRatePaise", "lowQuantityLimit", "minimumMarkupBps", "startingMarkupBps"];
  validateExactRowKeys(settings, [...keys, "impactBps"], keys, path, issues);
  if (Object.hasOwn(settings, "impactBps")) validateInteger(settings.impactBps, `${path}.impactBps`, issues, 0, Number.MAX_SAFE_INTEGER - 10_000);
  validateInteger(settings.baseRatePaise, `${path}.baseRatePaise`, issues, 0, Number.MAX_SAFE_INTEGER);
  validateCanonicalDecimal(settings.lowQuantityLimit, `${path}.lowQuantityLimit`, issues);
  for (const key of ["minimumMarkupBps", "startingMarkupBps"] as const) {
    validateInteger(settings[key], `${path}.${key}`, issues, 0,
      options.grossMargin ? 9_999 : Number.MAX_SAFE_INTEGER - 10_000);
  }
  if (typeof settings.minimumMarkupBps === "number" && typeof settings.startingMarkupBps === "number" && settings.startingMarkupBps < settings.minimumMarkupBps) {
    issues.push({ path: `${path}.startingMarkupBps`, code: "INVALID_MARKUP", message: options.grossMargin
      ? "Starting Gross Margin must be at least Min. Gross Margin."
      : "Starting markup must be at least the minimum markup." });
  }
}

function validateAdvancedPayload(
  record: Record<string, unknown>
): KnowledgeValidationIssue[] {
  const issues: KnowledgeValidationIssue[] = readInHouseUsagePolicy(record).issues.map(issue => ({
    path: `payload.${issue.path}`, code: "INVALID_IN_HOUSE_POLICY", message: issue.message
  }));
  if (Object.hasOwn(record, "inHouseComponents")) {
    const path = "payload.inHouseComponents";
    const rows = validateObjectArray(record.inHouseComponents, path, issues);
    if (rows.length > 50) issues.push({ path, code: "TOO_MANY_ITEMS", message: "Use at most 50 In-house components." });
    const ids = new Set<string>();
    const references = new Set<string>();
    rows.forEach((row, index) => {
      const rowPath = `${path}.${index}`;
      const keys = ["id", "basketId", "subBasketId", "inclusions", "exclusions", "labor", "material"];
      validateExactRowKeys(row, keys, keys, rowPath, issues);
      for (const key of ["id", "basketId", "subBasketId"] as const) {
        if (key === "subBasketId" && row[key] === null) continue;
        const value = row[key];
        if (typeof value !== "string" || !value || value.length > 128 || value !== value.trim()) {
          issues.push({ path: `${rowPath}.${key}`, code: "INVALID_REFERENCE", message: "Components require trimmed stable IDs of at most 128 characters." });
        }
      }
      if (row.subBasketId === null && row.id !== "legacy-in-house") {
        issues.push({ path: `${rowPath}.subBasketId`, code: "INVALID_REFERENCE", message: "Only the preserved legacy In-house component may omit a Sub Basket." });
      }
      addUniqueString(row.id, ids, `${rowPath}.id`, "DUPLICATE_ID", issues);
      addUniqueString(JSON.stringify([row.basketId, row.subBasketId]), references, `${rowPath}.subBasketId`, "DUPLICATE_COMPONENT", issues);
      for (const list of ["inclusions", "exclusions"] as const) validateModeScopeItems(row[list], `${rowPath}.${list}`, issues);
      validateModeScopeSelections(row, rowPath, issues);
      for (const scope of ["labor", "material"] as const) validateModeCalculationSettings(row[scope], `${rowPath}.${scope}`, issues, { grossMargin: true });
    });
  }
  validatePmcMarginRange(record, issues);
  validateSubVendorLisnoMarginRange(record, issues);
  if (record.modeCalculation !== undefined) validateModeCalculationSettings(record.modeCalculation, "payload.modeCalculation", issues);
  if (Object.hasOwn(record, "modeCalculations")) {
    const scopes = ["pmc", "sub_vendor", "in_house", "in_house_labor", "in_house_material"];
    const row = record.modeCalculations;
    if (!row || typeof row !== "object" || Array.isArray(row)) {
      issues.push(invalidTypeIssue("payload.modeCalculations", "an object with PMC, Sub-Vendor, Labor cost, and Material cost settings"));
    } else {
      const settings = row as Record<string, unknown>;
      const required = Object.hasOwn(record, "inHouseComponents") ? ["pmc", "sub_vendor"] : Object.hasOwn(settings, "in_house_labor") || Object.hasOwn(settings, "in_house_material")
        ? ["pmc", "sub_vendor", "in_house_labor", "in_house_material"] : ["pmc", "sub_vendor", "in_house"];
      validateExactRowKeys(settings, scopes, required, "payload.modeCalculations", issues);
      for (const scope of scopes) {
        if (Object.hasOwn(settings, scope) && !(Object.hasOwn(record, "inHouseComponents") && scope.startsWith("in_house"))) validateModeCalculationSettings(
          settings[scope],
          `payload.modeCalculations.${scope}`,
          issues,
          { grossMargin: scope === "in_house" || scope === "in_house_labor" || scope === "in_house_material" }
        );
      }
    }
  }
  if ("modeDescription" in record && record.modeDescription !== "") {
    validateNullableText(record.modeDescription, "payload.modeDescription", issues, AI_ESTIMATOR_KNOWLEDGE_MAX_TEXT);
  }
  if ("dependencies" in record) {
    validateRelationshipRows(
      record.dependencies,
      "payload.dependencies",
      issues,
      true
    );
  }
  if ("modeOverrides" in record) {
    const rows = validateObjectArray(record.modeOverrides, "payload.modeOverrides", issues);
    const ids = new Set<string>();
    const modeIds = new Set<string>();
    rows.forEach((row, index) => {
      const path = `payload.modeOverrides.${index}`;
      validateExactRowKeys(
        row,
        ["id", "modeId", "description", "active"],
        ["id", "modeId", "description", "active"],
        path,
        issues
      );
      validateStableId(row.id, `${path}.id`, issues);
      validateStableId(row.modeId, `${path}.modeId`, issues);
      validateText(row.description, `${path}.description`, issues, AI_ESTIMATOR_KNOWLEDGE_MAX_TEXT);
      validateBoolean(row.active, `${path}.active`, issues);
      addUniqueString(row.id, ids, `${path}.id`, "DUPLICATE_ID", issues);
      addUniqueString(
        row.modeId,
        modeIds,
        `${path}.modeId`,
        "DUPLICATE_MODE_OVERRIDE",
        issues
      );
    });
  }
  if ("revisionLineage" in record) {
    validateRevisionLineage(record.revisionLineage, issues);
  }
  if ("modeConfigurations" in record) {
    validateModeConfigurations(record.modeConfigurations, issues, Object.hasOwn(record, "inHouseComponents"));
  }
  return issues;
}

function validateModeConfigurations(
  value: unknown,
  issues: KnowledgeValidationIssue[],
  hasComponentScopes = false
): void {
  const path = "payload.modeConfigurations";
  const configurations = validateObjectArray(value, path, issues);
  const configurationIds = new Set<string>();
  const canonicalIdentities = new Set<string>();
  const legacyModeIds = new Set<string>();
  configurations.forEach((configuration, configurationIndex) => {
    const configurationPath = `${path}.${configurationIndex}`;
    validateExactRowKeys(
      configuration,
      ["id", "modeKind", "executionSource", "modeId", "fields", "inclusions", "exclusions"],
      ["id", "fields"],
      configurationPath,
      issues
    );
    validateModeOwnedStableId(configuration.id, `${configurationPath}.id`, issues);
    addUniqueString(
      configuration.id,
      configurationIds,
      `${configurationPath}.id`,
      "DUPLICATE_ID",
      issues
    );
    const hasModeKind = "modeKind" in configuration;
    const hasModeId = "modeId" in configuration;
    if (hasModeKind === hasModeId) {
      issues.push({
        path: configurationPath,
        code: "INVALID_MODE_CONFIGURATION_IDENTITY",
        message: "A Mode configuration must contain exactly one of modeKind or legacy modeId."
      });
    }
    if (hasModeKind) {
      validateClosedEnum(
        configuration.modeKind,
        AI_ESTIMATOR_KNOWLEDGE_MODE_KINDS,
        `${configurationPath}.modeKind`,
        issues
      );
      if (configuration.modeKind === "pmc") {
        if ("executionSource" in configuration) {
          issues.push(irrelevantFieldIssue(`${configurationPath}.executionSource`));
        }
        addUniqueString(
          "pmc",
          canonicalIdentities,
          `${configurationPath}.modeKind`,
          "DUPLICATE_MODE_CONFIGURATION",
          issues
        );
      } else if (configuration.modeKind === "execution") {
        if ("executionSource" in configuration) {
          validateClosedEnum(
            configuration.executionSource,
            AI_ESTIMATOR_KNOWLEDGE_EXECUTION_SOURCES,
            `${configurationPath}.executionSource`,
            issues
          );
        }
        const executionIdentity = typeof configuration.executionSource === "string" &&
          AI_ESTIMATOR_KNOWLEDGE_EXECUTION_SOURCES.includes(
            configuration.executionSource as never
          )
          ? `execution:${configuration.executionSource}`
          : "execution:unscoped";
        addUniqueString(
          executionIdentity,
          canonicalIdentities,
          "executionSource" in configuration
            ? `${configurationPath}.executionSource`
            : `${configurationPath}.modeKind`,
          "DUPLICATE_MODE_CONFIGURATION",
          issues
        );
      } else if ("executionSource" in configuration) {
        issues.push(irrelevantFieldIssue(`${configurationPath}.executionSource`));
      }
    }
    if (hasModeId) {
      if ("executionSource" in configuration) {
        issues.push(irrelevantFieldIssue(`${configurationPath}.executionSource`));
      }
      validateModeOwnedStableId(
        configuration.modeId,
        `${configurationPath}.modeId`,
        issues
      );
      addUniqueString(
        configuration.modeId,
        legacyModeIds,
        `${configurationPath}.modeId`,
        "DUPLICATE_MODE_CONFIGURATION",
        issues
      );
    }
    const ownsScope = !hasModeId && (
      configuration.modeKind === "pmc" ||
      (configuration.modeKind === "execution" && configuration.executionSource === "in_house")
    );
    const obsoleteInHouseScope = hasComponentScopes && configuration.modeKind === "execution" && configuration.executionSource === "in_house";
    for (const list of ["inclusions", "exclusions"] as const) {
      if (obsoleteInHouseScope || !(list in configuration)) continue;
      if (!ownsScope) {
        issues.push(irrelevantFieldIssue(`${configurationPath}.${list}`));
      }
      validateModeScopeItems(configuration[list], `${configurationPath}.${list}`, issues);
    }
    if (ownsScope && !obsoleteInHouseScope) {
      validateModeScopeSelections(configuration, configurationPath, issues);
    }
    validateModeConfigurationFields(
      configuration.fields,
      `${configurationPath}.fields`,
      issues
    );
  });
}

function validatePmcMarginRange(record: Record<string, unknown>, issues: KnowledgeValidationIssue[]): void {
  const minimumKey = "pmcMinimumMarginBps";
  const maximumKey = "pmcMarginBps";
  for (const [key, label] of [[minimumKey, "Min."], [maximumKey, "Max."]] as const) {
    if (!Object.hasOwn(record, key) || record[key] === null) continue;
    const value = record[key];
    if (!Number.isSafeInteger(value) || (value as number) < 1_000 || (value as number) > 2_000) {
      issues.push({
        path: `payload.${key}`,
        code: "INVALID_INTEGER",
        message: `${label} PMC Margin must be between 10% and 20%, with up to two decimal places.`
      });
    }
  }
  // A missing minimum is legacy data: its effective value equals maximum without changing storage.
  if (!Object.hasOwn(record, minimumKey)) return;
  if (!Object.hasOwn(record, maximumKey)) {
    issues.push({
      path: `payload.${maximumKey}`,
      code: "INCOMPLETE_MARGIN_RANGE",
      message: "Enter both Min. and Max. PMC Margin, or clear both values."
    });
    return;
  }
  const minimum = record[minimumKey];
  const maximum = record[maximumKey];
  const minimumEmpty = minimum === null;
  const maximumEmpty = maximum === null;
  if (minimumEmpty !== maximumEmpty) {
    issues.push({
      path: `payload.${minimumEmpty ? minimumKey : maximumKey}`,
      code: "INCOMPLETE_MARGIN_RANGE",
      message: "Enter both Min. and Max. PMC Margin, or clear both values."
    });
  } else if (Number.isSafeInteger(minimum) && Number.isSafeInteger(maximum) && (minimum as number) > (maximum as number)) {
    for (const key of [minimumKey, maximumKey]) {
      issues.push({
        path: `payload.${key}`,
        code: "INVALID_MARGIN_RANGE",
        message: "Min. PMC Margin must be less than or equal to Max. PMC Margin."
      });
    }
  }
}

function validateSubVendorLisnoMarginRange(record: Record<string, unknown>, issues: KnowledgeValidationIssue[]): void {
  const minimumKey = "subVendorMinimumMarginBps";
  const maximumKey = "subVendorMarginBps";
  for (const [key, label] of [[minimumKey, "Min."], [maximumKey, "Max."]] as const) {
    if (!Object.hasOwn(record, key) || record[key] === null) continue;
    const value = record[key];
    if (!Number.isSafeInteger(value) || (value as number) < 0 || (value as number) > 9_500) {
      issues.push({ path: `payload.${key}`, code: "INVALID_INTEGER",
        message: `${label} Lisno Margin must be between 0% and 95%, in multiples of 5%.` });
    } else if ((value as number) % 500 !== 0) {
      // Only formerly valid off-step values may use the unchanged Active-copy repair path.
      const repairableHistoricalValue = (value as number) >= 1_000 && (value as number) <= 2_000;
      issues.push({ path: `payload.${key}`, code: repairableHistoricalValue ? "INVALID_LISNO_MARGIN_INCREMENT" : "INVALID_INTEGER",
        message: `${label} Lisno Margin must be between 0% and 95%, in multiples of 5%.` });
    }
  }
  // A missing minimum is legacy data: its effective value equals maximum, without rewriting the payload.
  if (!Object.hasOwn(record, minimumKey)) return;
  const minimum = record[minimumKey];
  const maximum = record[maximumKey];
  const minimumEmpty = minimum === null;
  const maximumEmpty = !Object.hasOwn(record, maximumKey) || maximum === null;
  if (minimumEmpty !== maximumEmpty) {
    issues.push({ path: `payload.${minimumEmpty ? minimumKey : maximumKey}`, code: "INCOMPLETE_MARGIN_RANGE",
      message: "Enter both Min. and Max. Lisno Margin, or clear both values." });
  } else if (Number.isSafeInteger(minimum) && Number.isSafeInteger(maximum) && (minimum as number) > (maximum as number)) {
    for (const key of [minimumKey, maximumKey]) {
      issues.push({ path: `payload.${key}`, code: "INVALID_MARGIN_RANGE",
        message: "Min. Lisno Margin must be less than or equal to Max. Lisno Margin." });
    }
  }
}

function validateModeScopeItems(value: unknown, path: string, issues: KnowledgeValidationIssue[]): void {
  const rows = validateObjectArray(value, path, issues);
  const ids = new Set<string>();
  const names = new Set<string>();
  rows.forEach((row, index) => {
    const rowPath = `${path}.${index}`;
    validateExactRowKeys(row, ["id", "name", "selected"], ["id", "name", "selected"], rowPath, issues);
    validateModeOwnedStableId(row.id, `${rowPath}.id`, issues);
    validateText(row.name, `${rowPath}.name`, issues, AI_ESTIMATOR_KNOWLEDGE_MAX_SHORT_TEXT);
    validateBoolean(row.selected, `${rowPath}.selected`, issues);
    addUniqueString(row.id, ids, `${rowPath}.id`, "DUPLICATE_ID", issues);
    if (typeof row.name === "string" && row.name.trim()) {
      addUniqueString(normalizeKnowledgeIdentity(row.name), names, `${rowPath}.name`, "DUPLICATE_LABEL", issues);
    }
  });
}

function validateModeScopeSelections(
  configuration: Record<string, unknown>,
  path: string,
  issues: KnowledgeValidationIssue[]
): void {
  const selectedPaths = new Map<string, { inclusions: string[]; exclusions: string[] }>();
  for (const list of ["inclusions", "exclusions"] as const) {
    const rows = configuration[list];
    if (!Array.isArray(rows)) continue;
    rows.forEach((row, index) => {
      if (!row || typeof row !== "object" || Array.isArray(row) ||
        row.selected !== true || typeof row.name !== "string") return;
      const name = normalizeKnowledgeIdentity(row.name);
      if (!name) return;
      const paths = selectedPaths.get(name) ?? { inclusions: [], exclusions: [] };
      paths[list].push(`${path}.${list}.${index}.selected`);
      selectedPaths.set(name, paths);
    });
  }
  for (const { inclusions, exclusions } of selectedPaths.values()) {
    if (inclusions.length === 0 || exclusions.length === 0) continue;
    for (const selectionPath of [...inclusions, ...exclusions]) {
      issues.push({
        path: selectionPath,
        code: "CONFLICTING_SCOPE_SELECTION",
        message: "Select this value in either Inclusions or Exclusions. Uncheck or delete one of the selected items."
      });
    }
  }
}

function validateModeConfigurationFields(
  value: unknown,
  path: string,
  issues: KnowledgeValidationIssue[]
): void {
  const fields = validateObjectArray(value, path, issues);
  if (Array.isArray(value) && value.length > AI_ESTIMATOR_KNOWLEDGE_MAX_MODE_FIELDS) {
    issues.push({
      path,
      code: "TOO_MANY_MODE_FIELDS",
      message: `A mode configuration supports at most ${AI_ESTIMATOR_KNOWLEDGE_MAX_MODE_FIELDS} fields.`
    });
  }
  const fieldIds = new Set<string>();
  const normalizedLabels = new Set<string>();
  fields.forEach((field, fieldIndex) => {
    const fieldPath = `${path}.${fieldIndex}`;
    validateExactRowKeys(
      field,
      ["id", "type", "label", "options", "value"],
      ["id", "type", "label", "options"],
      fieldPath,
      issues
    );
    validateModeOwnedStableId(field.id, `${fieldPath}.id`, issues);
    validateClosedEnum(
      field.type,
      AI_ESTIMATOR_KNOWLEDGE_MODE_FIELD_TYPES,
      `${fieldPath}.type`,
      issues
    );
    validateText(
      field.label,
      `${fieldPath}.label`,
      issues,
      AI_ESTIMATOR_KNOWLEDGE_MAX_SHORT_TEXT
    );
    addUniqueString(field.id, fieldIds, `${fieldPath}.id`, "DUPLICATE_ID", issues);
    if (typeof field.label === "string" && field.label.trim().length > 0) {
      addUniqueString(
        normalizeKnowledgeIdentity(field.label),
        normalizedLabels,
        `${fieldPath}.label`,
        "DUPLICATE_LABEL",
        issues
      );
    }
    validateModeFieldOptions(field, fieldPath, issues);
    if ("value" in field) validateModeFieldValue(field.value, `${fieldPath}.value`, issues);
  });
}

function validateModeFieldOptions(
  field: Record<string, unknown>,
  path: string,
  issues: KnowledgeValidationIssue[]
): void {
  const optionsPath = `${path}.options`;
  const choiceType = field.type === "radio" || field.type === "dropdown";
  if (!Array.isArray(field.options)) {
    issues.push(invalidTypeIssue(optionsPath, "an array of strings"));
  } else if (choiceType) {
    if (field.options.length === 0) {
      issues.push(requiredIssue(optionsPath));
    }
    if (field.options.length > AI_ESTIMATOR_KNOWLEDGE_MAX_MODE_FIELD_OPTIONS) {
      issues.push({
        path: optionsPath,
        code: "TOO_MANY_OPTIONS",
        message: `A choice field supports at most ${AI_ESTIMATOR_KNOWLEDGE_MAX_MODE_FIELD_OPTIONS} options.`
      });
    }
    const normalizedOptions = new Set<string>();
    field.options.forEach((option, optionIndex) => {
      const optionPath = `${optionsPath}.${optionIndex}`;
      validateText(
        option,
        optionPath,
        issues,
        AI_ESTIMATOR_KNOWLEDGE_MAX_SHORT_TEXT
      );
      if (typeof option !== "string" || option.trim().length === 0) return;
      if (option !== option.trim()) {
        issues.push({
          path: optionPath,
          code: "OPTION_NOT_TRIMMED",
          message: "Mode field options must not have surrounding whitespace."
        });
      }
      addUniqueString(
        normalizeKnowledgeIdentity(option),
        normalizedOptions,
        optionPath,
        "DUPLICATE_OPTION",
        issues
      );
    });
  } else if (field.options.length > 0) {
    issues.push(irrelevantFieldIssue(optionsPath));
  }

}

function validateModeFieldValue(
  value: unknown,
  path: string,
  issues: KnowledgeValidationIssue[]
): void {
  if (
    value !== null &&
    typeof value !== "boolean" &&
    (typeof value !== "string" || value.length > AI_ESTIMATOR_KNOWLEDGE_MAX_TEXT)
  ) {
    issues.push(invalidTypeIssue(
      path,
      `a string up to ${AI_ESTIMATOR_KNOWLEDGE_MAX_TEXT} characters, a boolean, or null`
    ));
  }
}

function validateModeOwnedStableId(
  value: unknown,
  path: string,
  issues: KnowledgeValidationIssue[]
): void {
  const issueCount = issues.length;
  validateStableId(value, path, issues);
  if (
    issues.length === issueCount &&
    typeof value === "string" &&
    (value.trim().length === 0 || value !== value.trim())
  ) {
    issues.push({
      path,
      code: "INVALID_REFERENCE",
      message: "Generated stable IDs must be nonempty and must not have surrounding whitespace."
    });
  }
}

/*
 * Rows that name something in free text rather than pointing at a stable ID.
 * Used where the author is describing intent for the estimator, not linking
 * two configured items together.
 */
function validateNamedRows(
  value: unknown,
  path: string,
  issues: KnowledgeValidationIssue[],
  requirePriority: boolean
): void {
  const rows = validateObjectArray(value, path, issues);
  const ids = new Set<string>();
  const keys = requirePriority
    ? ["id", "name", "priorityId", "reason", "dependency", "active"]
    : ["id", "name", "reason", "active"];
  const required = keys.filter((key) => key !== "reason");
  rows.forEach((row, index) => {
    const rowPath = `${path}.${index}`;
    validateExactRowKeys(row, keys, required, rowPath, issues);
    validateStableId(row.id, `${rowPath}.id`, issues);
    validateText(row.name, `${rowPath}.name`, issues, AI_ESTIMATOR_KNOWLEDGE_MAX_SHORT_TEXT);
    if ("reason" in row) {
      validateNullableText(row.reason, `${rowPath}.reason`, issues, AI_ESTIMATOR_KNOWLEDGE_MAX_TEXT);
    }
    validateBoolean(row.active, `${rowPath}.active`, issues);
    addUniqueString(row.id, ids, `${rowPath}.id`, "DUPLICATE_ID", issues);
  });
}

function validateRelationshipRows(
  value: unknown,
  path: string,
  issues: KnowledgeValidationIssue[],
  requireMainLine: boolean
): void {
  const rows = validateObjectArray(value, path, issues);
  const ids = new Set<string>();
  const targetIds = new Set<string>();
  rows.forEach((row, index) => {
    const rowPath = `${path}.${index}`;
    validateExactRowKeys(
      row,
      ["id", "targetBasketId", "targetMainLineId", "reason", "active"],
      requireMainLine
        ? ["id", "targetMainLineId", "active"]
        : ["id", "active"],
      rowPath,
      issues
    );
    validateStableId(row.id, `${rowPath}.id`, issues);
    if ("targetBasketId" in row) {
      validateNullableStableId(row.targetBasketId, `${rowPath}.targetBasketId`, issues);
    }
    if ("targetMainLineId" in row) {
      validateNullableStableId(row.targetMainLineId, `${rowPath}.targetMainLineId`, issues);
    }
    const hasBasket = typeof row.targetBasketId === "string" && row.targetBasketId.trim().length > 0;
    const hasMainLine = typeof row.targetMainLineId === "string" && row.targetMainLineId.trim().length > 0;
    if (requireMainLine ? !hasMainLine : !hasBasket && !hasMainLine) {
      issues.push({
        path: `${rowPath}.targetMainLineId`,
        code: "REQUIRED_REFERENCE",
        message: requireMainLine
          ? "An item dependency requires a target Main Line stable ID."
          : "A relationship requires a target Basket or Main Line stable ID."
      });
    }
    if ("reason" in row) {
      validateNullableText(row.reason, `${rowPath}.reason`, issues, AI_ESTIMATOR_KNOWLEDGE_MAX_TEXT);
    }
    validateBoolean(row.active, `${rowPath}.active`, issues);
    addUniqueString(row.id, ids, `${rowPath}.id`, "DUPLICATE_ID", issues);
    if (hasBasket || hasMainLine) {
      addUniqueString(
        `${hasBasket ? row.targetBasketId : ""}\u0000${hasMainLine ? row.targetMainLineId : ""}`,
        targetIds,
        hasMainLine ? `${rowPath}.targetMainLineId` : `${rowPath}.targetBasketId`,
        "DUPLICATE_REFERENCE",
        issues
      );
    }
  });
}

function validateRevisionLineage(
  value: unknown,
  issues: KnowledgeValidationIssue[]
): void {
  const path = "payload.revisionLineage";
  const rows = validateObjectArray(value, path, issues);
  const revisionIds = new Set<string>();
  rows.forEach((row, index) => {
    const rowPath = `${path}.${index}`;
    validateExactRowKeys(
      row,
      [
        "revisionId",
        "sourceRevisionId",
        "revisionNumber",
        "status",
        "contentDigest",
        "activatedAt",
        "supersededAt"
      ],
      [
        "revisionId",
        "sourceRevisionId",
        "revisionNumber",
        "status",
        "contentDigest",
        "activatedAt",
        "supersededAt"
      ],
      rowPath,
      issues
    );
    validateStableId(row.revisionId, `${rowPath}.revisionId`, issues);
    validateNullableStableId(row.sourceRevisionId, `${rowPath}.sourceRevisionId`, issues);
    validateInteger(row.revisionNumber, `${rowPath}.revisionNumber`, issues, 1, Number.MAX_SAFE_INTEGER);
    validateClosedEnum(
      row.status,
      AI_ESTIMATOR_KNOWLEDGE_REVISION_STATUSES,
      `${rowPath}.status`,
      issues
    );
    if (
      row.contentDigest !== null &&
      (typeof row.contentDigest !== "string" || !/^[a-f0-9]{64}$/u.test(row.contentDigest))
    ) {
      issues.push({
        path: `${rowPath}.contentDigest`,
        code: "INVALID_DIGEST",
        message: "Revision lineage content digest must be a SHA-256 hex value or null."
      });
    }
    validateNullableIsoDate(row.activatedAt, `${rowPath}.activatedAt`, issues);
    validateNullableIsoDate(row.supersededAt, `${rowPath}.supersededAt`, issues);
    addUniqueString(
      row.revisionId,
      revisionIds,
      `${rowPath}.revisionId`,
      "DUPLICATE_ID",
      issues
    );
  });
}

function validateObjectArray(
  value: unknown,
  path: string,
  issues: KnowledgeValidationIssue[]
): Record<string, unknown>[] {
  if (!Array.isArray(value)) {
    issues.push(invalidTypeIssue(path, "an array"));
    return [];
  }
  const rows: Record<string, unknown>[] = [];
  value.forEach((entry, index) => {
    const row = validateObject(entry, `${path}.${index}`, issues);
    if (row) rows.push(row);
  });
  return rows;
}

function validateObject(
  value: unknown,
  path: string,
  issues: KnowledgeValidationIssue[]
): Record<string, unknown> | null {
  if (value === null || Array.isArray(value) || typeof value !== "object") {
    issues.push(invalidTypeIssue(path, "an object"));
    return null;
  }
  return value as Record<string, unknown>;
}

function validateExactRowKeys(
  row: Record<string, unknown>,
  allowedKeys: readonly string[],
  requiredKeys: readonly string[],
  path: string,
  issues: KnowledgeValidationIssue[]
): void {
  const allowed = new Set(allowedKeys);
  for (const key of Object.keys(row)) {
    if (!allowed.has(key)) {
      issues.push({
        path: `${path}.${key}`,
        code: "UNKNOWN_FIELD",
        message: `Field ${key} is not valid at ${path}.`
      });
    }
  }
  for (const key of requiredKeys) {
    if (!(key in row)) issues.push(requiredIssue(`${path}.${key}`));
  }
}

function validateStableIdArray(
  value: unknown,
  path: string,
  issues: KnowledgeValidationIssue[]
): void {
  if (!Array.isArray(value)) {
    issues.push(invalidTypeIssue(path, "an array of stable IDs"));
    return;
  }
  const ids = new Set<string>();
  value.forEach((entry, index) => {
    const itemPath = `${path}.${index}`;
    validateStableId(entry, itemPath, issues);
    addUniqueString(entry, ids, itemPath, "DUPLICATE_ID", issues);
  });
}

function validateStringArray(
  value: unknown,
  path: string,
  issues: KnowledgeValidationIssue[]
): void {
  if (!Array.isArray(value)) {
    issues.push(invalidTypeIssue(path, "an array of strings"));
    return;
  }
  const values = new Set<string>();
  value.forEach((entry, index) => {
    const itemPath = `${path}.${index}`;
    validateText(entry, itemPath, issues, AI_ESTIMATOR_KNOWLEDGE_MAX_SHORT_TEXT);
    addUniqueString(entry, values, itemPath, "DUPLICATE_VALUE", issues);
  });
}

function validateNullableStableId(
  value: unknown,
  path: string,
  issues: KnowledgeValidationIssue[]
): void {
  if (value !== null) validateStableId(value, path, issues);
}

function validateText(
  value: unknown,
  path: string,
  issues: KnowledgeValidationIssue[],
  maximumLength: number
): void {
  if (
    typeof value !== "string" ||
    value.trim().length === 0 ||
    value.length > maximumLength
  ) {
    issues.push(invalidTypeIssue(path, `a nonempty string up to ${maximumLength} characters`));
  }
}

function validateNullableText(
  value: unknown,
  path: string,
  issues: KnowledgeValidationIssue[],
  maximumLength: number
): void {
  if (value !== null) validateText(value, path, issues, maximumLength);
}

function validateBoolean(
  value: unknown,
  path: string,
  issues: KnowledgeValidationIssue[]
): void {
  if (typeof value !== "boolean") issues.push(invalidTypeIssue(path, "a boolean"));
}

function validateInteger(
  value: unknown,
  path: string,
  issues: KnowledgeValidationIssue[],
  minimum: number,
  maximum: number
): void {
  if (
    !Number.isSafeInteger(value) ||
    (value as number) < minimum ||
    (value as number) > maximum
  ) {
    issues.push({
      path,
      code: "INVALID_INTEGER",
      message: `${path} must be a safe integer between ${minimum} and ${maximum}.`
    });
  }
}

function validateClosedEnum(
  value: unknown,
  allowed: readonly string[],
  path: string,
  issues: KnowledgeValidationIssue[]
): void {
  if (typeof value !== "string" || !allowed.includes(value)) {
    issues.push({
      path,
      code: "INVALID_ENUM",
      message: `${path} must use a supported value.`
    });
  }
}

function validateCanonicalDecimal(
  value: unknown,
  path: string,
  issues: KnowledgeValidationIssue[]
): bigint | null {
  if (typeof value !== "string") {
    issues.push(invalidTypeIssue(path, "a canonical decimal string"));
    return null;
  }
  try {
    return parseScaledDecimal(value, 6);
  } catch (error) {
    issues.push({
      path,
      code: "INVALID_DECIMAL",
      message: error instanceof Error ? error.message : "Decimal value is invalid."
    });
    return null;
  }
}

function validatePositiveCanonicalDecimal(
  value: unknown,
  path: string,
  issues: KnowledgeValidationIssue[]
): bigint | null {
  const parsed = validateCanonicalDecimal(value, path, issues);
  if (parsed === 0n) {
    issues.push({
      path,
      code: "INVALID_RANGE",
      message: `${path} must be greater than zero.`
    });
  }
  return parsed;
}

function validateNullableCanonicalDecimal(
  value: unknown,
  path: string,
  issues: KnowledgeValidationIssue[]
): bigint | null {
  return value === null ? null : validateCanonicalDecimal(value, path, issues);
}

function validateNullableIsoDate(
  value: unknown,
  path: string,
  issues: KnowledgeValidationIssue[]
): void {
  if (value !== null && parseIsoDate(value) === null) {
    issues.push({
      path,
      code: "INVALID_DATE",
      message: `${path} must be an ISO date-time or null.`
    });
  }
}

function addUniqueString(
  value: unknown,
  values: Set<string>,
  path: string,
  code: string,
  issues: KnowledgeValidationIssue[]
): void {
  if (typeof value !== "string" || value.length === 0) return;
  if (values.has(value)) {
    issues.push({ path, code, message: `${path} must be unique.` });
  }
  values.add(value);
}

function requiredIssue(path: string): KnowledgeValidationIssue {
  return { path, code: "REQUIRED", message: `${path} is required.` };
}

function irrelevantFieldIssue(path: string): KnowledgeValidationIssue {
  return {
    path,
    code: "IRRELEVANT_FIELD",
    message: `${path} is not relevant for the selected type.`
  };
}

function invalidRangeIssue(path: string): KnowledgeValidationIssue {
  return {
    path,
    code: "INVALID_RANGE",
    message: `${path} cannot be less than its minimum.`
  };
}

function invalidTypeIssue(path: string, expected: string): KnowledgeValidationIssue {
  return {
    path,
    code: "INVALID_TYPE",
    message: `${path} must be ${expected}.`
  };
}

function validatePriceEntryCommands(value: unknown): KnowledgeValidationIssue[] {
  if (!Array.isArray(value)) {
    return [{ path: "payload.priceEntries", code: "INVALID_PRICE_ENTRIES", message: "Price entries must be an array of budget commands or version references." }];
  }
  const issues: KnowledgeValidationIssue[] = [];
  const identities = new Set<string>();
  value.forEach((entry, index) => {
    const path = `payload.priceEntries.${index}`;
    if (entry === null || Array.isArray(entry) || typeof entry !== "object") {
      issues.push({ path, code: "INVALID_PRICE_ENTRY", message: "Price entry must be an object." });
      return;
    }
    const record = entry as Record<string, unknown>;
    if (record.operation === "reference") {
      validateExactKeys(record, ["operation", "priceEntryId", "priceVersionId"], path, issues);
      validateStableId(record.priceEntryId, `${path}.priceEntryId`, issues);
      validateStableId(record.priceVersionId, `${path}.priceVersionId`, issues);
      const identity = `reference:${String(record.priceVersionId)}`;
      if (identities.has(identity)) issues.push({ path, code: "DUPLICATE_PRICE_ENTRY", message: "Price version references must be unique." });
      identities.add(identity);
      return;
    }
    if (record.operation === "set_budget") {
      validateExactKeys(
        record,
        [
          "operation", "sourcePriceVersionId", "vendorId", "uomId",
          "inputAmountPaise", "effectiveFrom", "effectiveTo"
        ],
        path,
        issues,
        ["sourcePriceVersionId"]
      );
      if (record.sourcePriceVersionId !== undefined && record.sourcePriceVersionId !== null) {
        validateStableId(record.sourcePriceVersionId, `${path}.sourcePriceVersionId`, issues);
      }
      for (const key of ["vendorId", "uomId"] as const) {
        validateStableId(record[key], `${path}.${key}`, issues);
      }
      if (!Number.isSafeInteger(record.inputAmountPaise) || (record.inputAmountPaise as number) < 0 || (record.inputAmountPaise as number) > AI_ESTIMATOR_KNOWLEDGE_MAX_MONEY_PAISE) {
        issues.push({ path: `${path}.inputAmountPaise`, code: "INVALID_AMOUNT", message: "Budget input must be a nonnegative safe integer in paise." });
      }
      const from = parseIsoDate(record.effectiveFrom);
      const to = record.effectiveTo === null ? null : parseIsoDate(record.effectiveTo);
      if (from === null) issues.push({ path: `${path}.effectiveFrom`, code: "INVALID_DATE", message: "Budget start must be an ISO date-time." });
      if (record.effectiveTo !== null && to === null) issues.push({ path: `${path}.effectiveTo`, code: "INVALID_DATE", message: "Budget end must be an ISO date-time or null." });
      if (from !== null && to !== null && from.getTime() >= to.getTime()) issues.push({ path: `${path}.effectiveTo`, code: "INVALID_EFFECTIVE_WINDOW", message: "Budget end must be later than its start." });
      const sourceIdentity = record.sourcePriceVersionId == null
        ? null
        : `set_budget:${String(record.sourcePriceVersionId)}`;
      if (sourceIdentity && identities.has(sourceIdentity)) {
        issues.push({ path, code: "DUPLICATE_PRICE_ENTRY", message: "A saved budget can be updated only once per request." });
      }
      if (sourceIdentity) identities.add(sourceIdentity);
      return;
    }
    if (record.operation !== "append") {
      issues.push({ path: `${path}.operation`, code: "INVALID_PRICE_OPERATION", message: "Price entry operation must be set_budget, append, or reference." });
      return;
    }
    validateExactKeys(record, [
      "operation", "priceEntryId", "vendorId", "uomId", "specificationId", "modeId",
      "taxRuleId", "taxVersionId", "inputAmountPaise", "treatment", "effectiveFrom",
      "effectiveTo", "status"
    ], path, issues);
    for (const key of ["priceEntryId", "vendorId", "uomId", "taxRuleId", "taxVersionId"] as const) {
      validateStableId(record[key], `${path}.${key}`, issues);
    }
    if (record.specificationId !== null) {
      issues.push({
        path: `${path}.specificationId`,
        code: "INVALID_PRICE_SPECIFICATION_SCOPE",
        message: "New prices cannot be scoped to a descriptive Specification; specificationId must be null."
      });
    }
    if (record.modeId !== null) {
      validateStableId(record.modeId, `${path}.modeId`, issues);
    }
    if (!Number.isSafeInteger(record.inputAmountPaise) || (record.inputAmountPaise as number) < 0 || (record.inputAmountPaise as number) > AI_ESTIMATOR_KNOWLEDGE_MAX_MONEY_PAISE) {
      issues.push({ path: `${path}.inputAmountPaise`, code: "INVALID_AMOUNT", message: "Price input must be a nonnegative safe integer in paise." });
    }
    if (!AI_ESTIMATOR_KNOWLEDGE_TAX_TREATMENTS.includes(record.treatment as never)) {
      issues.push({ path: `${path}.treatment`, code: "INVALID_TAX_TREATMENT", message: "Price tax treatment is invalid." });
    }
    if (!AI_ESTIMATOR_KNOWLEDGE_VERSION_STATUSES.includes(record.status as never)) {
      issues.push({ path: `${path}.status`, code: "INVALID_STATUS", message: "Price version status is invalid." });
    }
    const from = parseIsoDate(record.effectiveFrom);
    const to = record.effectiveTo === null ? null : parseIsoDate(record.effectiveTo);
    if (from === null) issues.push({ path: `${path}.effectiveFrom`, code: "INVALID_DATE", message: "Price effective start must be an ISO date-time." });
    if (record.effectiveTo !== null && to === null) issues.push({ path: `${path}.effectiveTo`, code: "INVALID_DATE", message: "Price effective end must be an ISO date-time or null." });
    if (from !== null && to !== null && from.getTime() >= to.getTime()) issues.push({ path: `${path}.effectiveTo`, code: "INVALID_EFFECTIVE_WINDOW", message: "Price effective end must be later than its start." });
    const identity = `append:${String(record.priceEntryId)}:${String(record.effectiveFrom)}`;
    if (identities.has(identity)) issues.push({ path, code: "DUPLICATE_PRICE_ENTRY", message: "Proposed price append commands must be unique." });
    identities.add(identity);
  });
  return issues;
}

function validateExactKeys(
  record: Record<string, unknown>,
  allowedKeys: readonly string[],
  path: string,
  issues: KnowledgeValidationIssue[],
  optionalKeys: readonly string[] = []
): void {
  const allowed = new Set(allowedKeys);
  const optional = new Set(optionalKeys);
  for (const key of Object.keys(record)) {
    if (!allowed.has(key)) issues.push({ path: `${path}.${key}`, code: "UNKNOWN_FIELD", message: `Field ${key} is not valid for this price entry operation.` });
  }
  for (const key of allowedKeys) {
    if (!optional.has(key) && !(key in record)) issues.push({ path: `${path}.${key}`, code: "REQUIRED", message: `Price entry field ${key} is required.` });
  }
}

function validateStableId(
  value: unknown,
  path: string,
  issues: KnowledgeValidationIssue[]
): void {
  if (typeof value !== "string" || value.length === 0 || value.length > 240) {
    issues.push({ path, code: "INVALID_REFERENCE", message: "References require a bounded stable ID." });
  }
}

function parseIsoDate(value: unknown): Date | null {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}T/u.test(value)) return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export function assertValidKnowledgeSectionPayload(
  sectionKey: KnowledgeSectionKey,
  payload: unknown
): void {
  const issues = validateKnowledgeSectionPayload(sectionKey, payload);
  if (issues.length > 0) throw new KnowledgeValidationError(issues);
}
