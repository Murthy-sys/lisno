import { z } from "zod";
import type { KnowledgeCompletenessSummary } from "../contracts/ai-estimator-knowledge.js";
import { canonicalizeScaledDecimal, parseScaledDecimal } from "./ai-estimator-knowledge-calculation.js";
import { normalizeKnowledgeIdentity } from "./ai-estimator-knowledge.js";

export const KNOWLEDGE_MATERIAL_OPTION_KINDS = ["brand", "material_type", "pack_size", "material_category"] as const;
export const KNOWLEDGE_MATERIAL_LEAD_TIMES = ["under_1_day", "under_3_days", "under_7_days", "15_days"] as const;
const label = z.string().trim().min(1).max(200);
const reference = z.string().min(1).max(160).regex(/^[A-Za-z0-9][A-Za-z0-9_.:-]*$/u);
const fieldId = reference.refine(id => !["__proto__", "constructor", "prototype"].includes(id), "Enter a valid field identifier.");
const decimalScale = 18;
const materialDecimal = z.string().max(64).regex(/^(0|[1-9]\d*)(\.\d{1,18})?$/u)
  .transform(value => canonicalizeScaledDecimal(value, decimalScale));
const nonnegativeVersion = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
const version = nonnegativeVersion.min(1);
export const MATERIAL_VERIFICATION_ROLES = ["designer", "procurement", "site_manager", "super_admin"] as const;
export type MaterialVerificationRole = (typeof MATERIAL_VERIFICATION_ROLES)[number];
export const MATERIAL_UNIT_PURPOSES = ["work", "material", "pack"] as const;
const uniqueRoles = z.array(z.enum(MATERIAL_VERIFICATION_ROLES)).max(MATERIAL_VERIFICATION_ROLES.length)
  .refine(roles => new Set(roles).size === roles.length, "Select each verification role only once.");
const positiveMaterialDecimal = materialDecimal.refine(value => value !== "0", "Enter an amount greater than zero.");
const wholePositive = z.number().int().min(1).max(Number.MAX_SAFE_INTEGER);
const detailText = z.string().trim().min(1).max(2000);
const detailLabels = z.array(label).max(50);
const uniqueReferences = z.array(reference).max(50)
  .refine(values => new Set(values).size === values.length, "Select each value only once.");

export const materialUnitMetadataSchema = z.object({
  purposes: z.array(z.enum(MATERIAL_UNIT_PURPOSES)).min(1).max(MATERIAL_UNIT_PURPOSES.length)
    .refine(values => new Set(values).size === values.length, "Select each unit purpose only once.").optional(),
  dimension: label.optional(),
  baseFactor: positiveMaterialDecimal.optional()
}).strict();

export const materialNameCreateSchema = z.object({ name: label, categoryId: reference, materialTypeId: reference }).strict();
export const materialNameListSchema = z.object({
  id: reference.optional(), categoryId: reference.optional(), materialTypeId: reference.optional(), search: label.optional()
}).strict();
export type MaterialNameCreate = z.infer<typeof materialNameCreateSchema>;
export type MaterialNameList = z.infer<typeof materialNameListSchema>;
export interface MaterialNameOption extends MaterialNameCreate { id: string }

const technicalMeasurement = z.object({ value: z.number().finite().min(0), unit: z.string().trim().min(1).max(80) }).strict();
export const materialTechnicalDetailsSchema = z.object({
  length: technicalMeasurement.optional(), width: technicalMeasurement.optional(), height: technicalMeasurement.optional(),
  thickness: technicalMeasurement.optional(), diameter: technicalMeasurement.optional(), weight: technicalMeasurement.optional(),
  technicalRating: technicalMeasurement.optional(), warrantyPeriod: technicalMeasurement.optional(),
  colour: z.string().trim().min(1).max(240).optional(), finish: z.string().trim().min(1).max(240).optional(),
  materialGrade: z.string().trim().min(1).max(240).optional(), materialComposition: z.string().trim().min(1).max(240).optional()
}).strict();

export const materialItemDetailsSchema = z.object({
  technicalDetails: materialTechnicalDetailsSchema.optional(),
  materialId: reference.optional(),
  categoryId: reference.optional(),
  sku: label.optional(),
  materialUnitId: reference.optional(),
  packUnitId: reference.optional(),
  imageId: reference.optional(),
  leadTimeDays: z.number().int().min(0).max(3650).optional(),
  product: z.object({
    code: label.optional(), model: label.optional(), sizes: detailLabels.optional(), finishes: detailLabels.optional(),
    variants: detailLabels.optional(), catalogueId: reference.optional(), datasheetId: reference.optional(),
    warrantyMonths: wholePositive.max(1200).optional()
  }).strict().optional(),
  commercial: z.object({
    referencePricePaise: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER).optional(),
    priceBasis: z.enum(["per_pack", "per_unit"]).optional(),
    gstBps: z.number().int().min(0).max(10_000).optional(),
    preferredVendorId: reference.optional(), alternativeVendorIds: uniqueReferences.optional(),
    validFrom: z.string().date().optional(), validTo: z.string().date().optional(),
    paymentTerms: detailText.optional()
  }).strict().superRefine((value, context) => {
    if ((value.referencePricePaise === undefined) !== (value.priceBasis === undefined)) {
      context.addIssue({ code: "custom", path: ["priceBasis"], message: "Enter a reference price and price basis together." });
    }
    if (value.validFrom && value.validTo && value.validFrom > value.validTo) {
      context.addIssue({ code: "custom", path: ["validTo"], message: "Choose a date on or after the start date." });
    }
    if (value.preferredVendorId && value.alternativeVendorIds?.includes(value.preferredVendorId)) {
      context.addIssue({ code: "custom", path: ["alternativeVendorIds"], message: "Choose alternatives other than the preferred vendor." });
    }
  }).optional(),
  quality: z.object({
    sampleRequired: z.boolean().optional(), sampleApprovalRequired: z.boolean().optional(), inspectionRequired: z.boolean().optional(),
    warrantyRequired: z.boolean().optional(), inspectionParameters: detailLabels.optional(), acceptanceCriteria: detailText.optional(),
    tolerance: label.optional(), warrantyMonths: wholePositive.max(1200).optional(), replacementPolicy: detailText.optional(),
    requiredDocuments: detailLabels.optional()
  }).strict().superRefine((value, context) => {
    if (value.sampleApprovalRequired && !value.sampleRequired) {
      context.addIssue({ code: "custom", path: ["sampleApprovalRequired"], message: "Require a sample before requiring sample approval." });
    }
    if (value.warrantyRequired && value.warrantyMonths === undefined) {
      context.addIssue({ code: "custom", path: ["warrantyMonths"], message: "Enter the required warranty duration in months." });
    }
  }).optional(),
  delivery: z.object({
    conditions: detailText.optional(), instructions: detailText.optional(), location: label.optional(), storage: detailText.optional()
  }).strict().optional()
}).strict();

const specificationValueSchema = z.union([
  z.string().trim().min(1).max(4000),
  z.boolean(),
  z.array(label).max(50).refine(values => new Set(values).size === values.length, "Select each value only once.")
]);

export const specificationFieldSchema = z.object({
  id: fieldId,
  label,
  kind: z.enum(["text", "decimal", "choice", "boolean", "multi_choice", "date", "measurement", "file"]),
  helpText: detailText.optional(),
  displayOrder: z.number().int().min(0).max(10_000).optional(),
  active: z.boolean().optional(),
  scope: z.enum(["material", "brand"]).optional(),
  required: z.boolean(),
  unit: label.optional(),
  minimum: materialDecimal.optional(),
  maximum: materialDecimal.optional(),
  choices: z.array(z.object({ id: reference, label }).strict()).min(1).max(100).optional(),
  groupLabel: label.optional(),
  groupOrder: z.number().int().min(0).max(10_000).optional(),
  defaultValue: specificationValueSchema.optional(),
  decimalPrecision: z.number().int().min(0).max(18).optional(),
  minimumLength: z.number().int().min(1).max(4000).optional(),
  maximumLength: z.number().int().min(1).max(4000).optional(),
  pattern: z.string().max(128).regex(/^\^\[[A-Za-z0-9 _.,@/+-]+\](?:\{\d{1,4}(?:,\d{1,4})?\}|[+*?])?\$$/u).optional(),
  allowCustomValues: z.boolean().optional()
}).strict().superRefine((field, context) => {
  const issue = (key: string, message: string) => context.addIssue({ code: "custom", path: [key], message });
  if (field.kind !== "decimal" && field.kind !== "measurement") {
    for (const key of ["unit", "minimum", "maximum"] as const) {
      if (field[key] !== undefined) issue(key, "Only decimals can declare units and bounds.");
    }
  }
  if (field.minimum !== undefined && field.maximum !== undefined &&
    parseScaledDecimal(field.minimum, decimalScale) > parseScaledDecimal(field.maximum, decimalScale)) {
    issue("maximum", "The maximum must be at least the minimum.");
  }
  if (field.kind === "measurement" && !field.unit) issue("unit", "Choose the measurement unit.");
  if (field.decimalPrecision !== undefined && field.kind !== "decimal" && field.kind !== "measurement") issue("decimalPrecision", "Precision applies to numeric fields.");
  if (field.minimumLength !== undefined || field.maximumLength !== undefined || field.pattern !== undefined) {
    if (field.kind !== "text") issue("minimumLength", "Text rules apply to text fields.");
    if ((field.minimumLength ?? 0) > (field.maximumLength ?? 4000)) issue("maximumLength", "Maximum length must be at least the minimum.");
    if (field.pattern) {
      try { new RegExp(field.pattern, "u"); }
      catch { issue("pattern", "Enter a valid character class and length rule."); }
    }
  }
  if (field.allowCustomValues && field.kind !== "choice" && field.kind !== "multi_choice") issue("allowCustomValues", "Custom values apply to choice fields.");
  if (field.kind === "file" && field.defaultValue !== undefined) issue("defaultValue", "Files cannot have a shared default.");
  if (field.kind === "choice" || field.kind === "multi_choice") {
    if (!field.choices) issue("choices", "Add at least one choice.");
    else if (new Set(field.choices.map(choice => choice.id)).size !== field.choices.length) issue("choices", "Choice IDs must be unique.");
  } else if (field.choices) issue("choices", "Only choice and multi-select fields can declare choices.");
});

export const materialSpecificationCommandSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("save_draft"),
    expectedVersion: nonnegativeVersion,
    categoryId: reference.optional(),
    fields: z.array(specificationFieldSchema).max(50)
      .refine(fields => new Set(fields.map(field => field.id)).size === fields.length, "Field IDs must be unique.")
  }).strict(),
  z.object({
    action: z.literal("save_mapping"),
    expectedVersion: nonnegativeVersion,
    categoryId: reference,
    mappings: z.array(z.object({
      fieldId,
      required: z.boolean().optional(),
      unit: label.optional(),
      choiceIds: uniqueReferences.optional(),
      defaultValue: specificationValueSchema.nullable().optional(),
      scope: z.enum(["material", "brand"]).optional(),
      displayOrder: z.number().int().min(0).max(10_000).optional()
    }).strict()).max(50).refine(items => new Set(items.map(entry => entry.fieldId)).size === items.length, "Map each field once.")
  }).strict(),
  z.object({ action: z.literal("activate"), definitionId: reference, expectedVersion: version }).strict(),
  z.object({ action: z.literal("retire"), definitionId: reference, expectedVersion: version }).strict()
]);
export type MaterialSpecificationCommand = z.infer<typeof materialSpecificationCommandSchema>;
export type MaterialSpecificationField = z.infer<typeof specificationFieldSchema>;
export interface MaterialSpecificationDefinition {
  readonly id: string;
  readonly materialTypeId: string;
  readonly categoryId?: string;
  readonly revisionNumber: number;
  readonly version: number;
  readonly status: "draft" | "active" | "retired";
  readonly fields: readonly MaterialSpecificationField[];
  readonly mappings?: Extract<MaterialSpecificationCommand, { action: "save_mapping" }>["mappings"];
  readonly updatedAt: string;
}
export interface MaterialSpecificationList {
  readonly items: readonly MaterialSpecificationDefinition[];
}

const specificationValuesSchema = z.object({
  definitionId: reference,
  values: z.record(fieldId, z.union([specificationValueSchema, z.literal("")]))
    .refine(values => Object.keys(values).length <= 50, "At most 50 specification values are allowed.")
}).strict();
const materialConsumptionSchema = z.object({
  workUomId: reference,
  unitsPerWorkUnit: positiveMaterialDecimal,
  materialUnit: label
}).strict();
export const knowledgeMaterialConsumptionUpdateSchema = z.object({
  expectedVersion: version,
  consumption: materialConsumptionSchema.nullable()
}).strict();

export const knowledgeMaterialSchema = z.object({
  description: z.string().trim().min(1).max(4000).optional(),
  brandId: reference.optional(),
  packSize: label.optional(),
  minimumOrderQuantity: z.number().int().min(1).max(Number.MAX_SAFE_INTEGER).optional(),
  verificationBeforeDelivery: z.boolean().optional(),
  verificationAfterDelivery: z.boolean().optional(),
  beforeDeliveryResponsibleRoles: uniqueRoles.optional(),
  afterDeliveryResponsibleRoles: uniqueRoles.optional(),
  details: materialItemDetailsSchema.optional(),
  leadTime: z.enum(KNOWLEDGE_MATERIAL_LEAD_TIMES).optional(),
  stockCheckRequired: z.boolean().optional(),
  materialTypeId: reference.optional(),
  pricePaise: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER).optional(),
  specification: specificationValuesSchema.optional(),
  packQuantity: z.object({
    quantity: positiveMaterialDecimal,
    unit: label
  }).strict().optional(),
  materialGroupId: reference.optional(),
  consumption: materialConsumptionSchema.optional()
}).strict();

export const KNOWLEDGE_MATERIAL_MAX_ITEMS = 100;
export const knowledgeMaterialItemSchema = knowledgeMaterialSchema.extend({ id: reference });
export const knowledgeMaterialItemsSchema = z.array(knowledgeMaterialItemSchema).max(KNOWLEDGE_MATERIAL_MAX_ITEMS)
  .refine(items => new Set(items.map(item => item.id)).size === items.length, "Material item IDs must be unique.");
const materialWriteSchema = knowledgeMaterialSchema.omit({ consumption: true, materialGroupId: true });
const itemValue = materialWriteSchema.required({ description: true, brandId: true, packSize: true,
  minimumOrderQuantity: true, materialTypeId: true });
const materialWriteOperations = [
  z.object({ operation: z.literal("add"), id: reference, value: itemValue, variantOfId: reference.optional() }).strict(),
  z.object({ operation: z.literal("update"), id: reference, value: itemValue }).strict()
] as const;
export const knowledgeMaterialItemChangeSchema = z.discriminatedUnion("operation", [
  materialWriteOperations[0],
  materialWriteOperations[1],
  z.object({ operation: z.literal("remove"), id: reference }).strict()
]);
export const knowledgeMaterialBatchUpdateSchema = z.object({
  expectedVersion: version,
  itemChanges: z.array(z.discriminatedUnion("operation", materialWriteOperations)).min(1).max(KNOWLEDGE_MATERIAL_MAX_ITEMS)
    .refine(changes => new Set(changes.map(change => change.id)).size === changes.length, "Edit each Material item only once per batch.")
}).strict();

export const knowledgeMaterialUpdateSchema = z.object({
  expectedVersion: z.number().int().min(1).max(Number.MAX_SAFE_INTEGER),
  category: z.enum(["work", "material"]),
  material: materialWriteSchema.optional(),
  itemChange: knowledgeMaterialItemChangeSchema.optional(),
  brandSelection: z.object({
    editedItemId: reference.optional(),
    materialTypeId: reference,
    materialId: reference.optional(),
    brandIds: z.array(reference).max(KNOWLEDGE_MATERIAL_MAX_ITEMS)
      .refine(ids => new Set(ids).size === ids.length, "Select each brand only once."),
    newItemDetails: itemValue.omit({ brandId: true, materialTypeId: true }).strict().optional(),
    editedItemDetails: itemValue.omit({ brandId: true, materialTypeId: true }).strict().optional(),
    brandItemDetails: z.record(fieldId, itemValue.omit({ brandId: true, materialTypeId: true }).strict()).optional()
  }).strict().refine(selection => !selection.brandItemDetails ||
    Object.keys(selection.brandItemDetails).every(brandId => selection.brandIds.includes(brandId)),
  "Provide variant details only for selected brands.").optional()
}).strict().refine(input => [input.material, input.itemChange, input.brandSelection].filter(Boolean).length <= 1,
  "Provide one Material change per request.").refine(input => !input.brandSelection || input.category === "material",
  "Brand selections belong to Material configuration.");
export const knowledgeMaterialOptionCreateSchema = z.object({
  kind: z.enum(KNOWLEDGE_MATERIAL_OPTION_KINDS), name: label
}).strict();
export const knowledgeMaterialTypeLabelUpdateSchema = z.object({
  expectedName: label,
  newName: label.refine(name => {
    const normalized = normalizeKnowledgeIdentity(name);
    return normalized.length >= 1 && normalized.length <= 200;
  }, "Enter a valid Material type label.")
}).strict();
export const knowledgeMaterialOptionListSchema = z.object({
  kind: z.enum(KNOWLEDGE_MATERIAL_OPTION_KINDS), mainLineId: reference.optional()
}).strict();

export type KnowledgeMaterialConfiguration = z.infer<typeof knowledgeMaterialSchema>;
export type KnowledgeMaterialItem = z.infer<typeof knowledgeMaterialItemSchema>;
export type KnowledgeMaterialUpdate = z.infer<typeof knowledgeMaterialUpdateSchema>;
export type KnowledgeMaterialBatchUpdate = z.infer<typeof knowledgeMaterialBatchUpdateSchema>;
export type KnowledgeMaterialConsumptionUpdate = z.infer<typeof knowledgeMaterialConsumptionUpdateSchema>;
export type KnowledgeMaterialOptionKind = typeof KNOWLEDGE_MATERIAL_OPTION_KINDS[number];
export type KnowledgeMaterialTypeLabelUpdate = z.infer<typeof knowledgeMaterialTypeLabelUpdateSchema>;
export interface KnowledgeMaterialOption { id: string; kind: KnowledgeMaterialOptionKind; name: string }

export function normalizedMaterialItems(material: KnowledgeMaterialConfiguration | null | undefined,
  materialItems?: readonly KnowledgeMaterialItem[]): KnowledgeMaterialItem[] {
  if (materialItems !== undefined) return materialItems.map(item => ({ ...item }));
  return material && Object.keys(material).length ? [{ ...material, id: "legacy-material" }] : [];
}

export function materialCompleteness(material: KnowledgeMaterialConfiguration | null | undefined,
  materialItems?: readonly KnowledgeMaterialItem[]): KnowledgeCompletenessSummary {
  const labels = {
    description: "Description", brandId: "Brand", packSize: "Pack size", minimumOrderQuantity: "Minimum order quantity",
    verificationBeforeDelivery: "Verification before delivery", verificationAfterDelivery: "Verification after delivery",
    leadTime: "Lead time", stockCheckRequired: "Stock check requirement", materialTypeId: "Material type"
  } satisfies Partial<Record<keyof KnowledgeMaterialConfiguration, string>>;
  const items = normalizedMaterialItems(material, materialItems);
  const findings = items.flatMap(item => (Object.keys(labels) as (keyof typeof labels)[])
    .filter(key => (item[key] === undefined || item[key] === null) && (key !== "leadTime" || item.details?.leadTimeDays === undefined))
    .map(key => ({ code: `MATERIAL_${key.toUpperCase()}_REQUIRED`, sectionKey: "advanced" as const,
      message: `${labels[key]} is required for item ${item.id} before activation.`, blocking: true })));
  if (!items.length) findings.push({ code: "MATERIAL_ITEM_REQUIRED", sectionKey: "advanced",
    message: "Add at least one Material item before activation.", blocking: true });
  const fields = items.length * Object.keys(labels).length;
  return { percentage: fields ? Math.round((fields - findings.length) * 100 / fields) : 0,
    sections: [{ sectionKey: "advanced", state: findings.length ? "needs_attention" : "complete", findings }],
    blockers: findings, warnings: [] };
}
