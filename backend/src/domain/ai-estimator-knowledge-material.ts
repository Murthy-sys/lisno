import { z } from "zod";
import type { KnowledgeCompletenessSummary } from "../contracts/ai-estimator-knowledge.js";

export const KNOWLEDGE_MATERIAL_OPTION_KINDS = ["brand", "material_type", "pack_size"] as const;
export const KNOWLEDGE_MATERIAL_LEAD_TIMES = ["under_1_day", "under_3_days", "under_7_days", "15_days"] as const;
const label = z.string().trim().min(1).max(200);
const reference = z.string().min(1).max(160).regex(/^[A-Za-z0-9][A-Za-z0-9_.:-]*$/u);

export const knowledgeMaterialSchema = z.object({
  description: z.string().trim().min(1).max(4000).optional(),
  brandId: reference.optional(),
  packSize: label.optional(),
  minimumOrderQuantity: z.number().int().min(1).max(Number.MAX_SAFE_INTEGER).optional(),
  verificationBeforeDelivery: z.boolean().optional(),
  verificationAfterDelivery: z.boolean().optional(),
  leadTime: z.enum(KNOWLEDGE_MATERIAL_LEAD_TIMES).optional(),
  stockCheckRequired: z.boolean().optional(),
  materialTypeId: reference.optional(),
  pricePaise: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER).optional()
}).strict();

export const KNOWLEDGE_MATERIAL_MAX_ITEMS = 100;
export const knowledgeMaterialItemSchema = knowledgeMaterialSchema.extend({ id: reference });
export const knowledgeMaterialItemsSchema = z.array(knowledgeMaterialItemSchema).max(KNOWLEDGE_MATERIAL_MAX_ITEMS)
  .refine(items => new Set(items.map(item => item.id)).size === items.length, "Material item IDs must be unique.");
const itemValue = knowledgeMaterialSchema.required({ description: true, brandId: true, packSize: true,
  minimumOrderQuantity: true, materialTypeId: true });
export const knowledgeMaterialItemChangeSchema = z.discriminatedUnion("operation", [
  z.object({ operation: z.literal("add"), id: reference, value: itemValue }).strict(),
  z.object({ operation: z.literal("update"), id: reference, value: itemValue }).strict(),
  z.object({ operation: z.literal("remove"), id: reference }).strict()
]);

export const knowledgeMaterialUpdateSchema = z.object({
  expectedVersion: z.number().int().min(1).max(Number.MAX_SAFE_INTEGER),
  category: z.enum(["work", "material"]),
  material: knowledgeMaterialSchema.optional(),
  itemChange: knowledgeMaterialItemChangeSchema.optional(),
  brandSelection: z.object({
    editedItemId: reference.optional(),
    materialTypeId: reference,
    brandIds: z.array(reference).max(KNOWLEDGE_MATERIAL_MAX_ITEMS)
      .refine(ids => new Set(ids).size === ids.length, "Select each brand only once."),
    newItemDetails: itemValue.omit({ brandId: true, materialTypeId: true }).strict().optional()
  }).strict().optional()
}).strict().refine(input => [input.material, input.itemChange, input.brandSelection].filter(Boolean).length <= 1,
  "Provide one Material change per request.").refine(input => !input.brandSelection || input.category === "material",
  "Brand selections belong to Material configuration.");
export const knowledgeMaterialOptionCreateSchema = z.object({
  kind: z.enum(KNOWLEDGE_MATERIAL_OPTION_KINDS), name: label
}).strict();
export const knowledgeMaterialOptionListSchema = z.object({
  kind: z.enum(KNOWLEDGE_MATERIAL_OPTION_KINDS), mainLineId: reference.optional()
}).strict();

export type KnowledgeMaterialConfiguration = z.infer<typeof knowledgeMaterialSchema>;
export type KnowledgeMaterialItem = z.infer<typeof knowledgeMaterialItemSchema>;
export type KnowledgeMaterialUpdate = z.infer<typeof knowledgeMaterialUpdateSchema>;
export type KnowledgeMaterialOptionKind = typeof KNOWLEDGE_MATERIAL_OPTION_KINDS[number];
export interface KnowledgeMaterialOption { id: string; kind: KnowledgeMaterialOptionKind; name: string }

export function normalizedMaterialItems(material: KnowledgeMaterialConfiguration | null | undefined,
  materialItems?: readonly KnowledgeMaterialItem[]): KnowledgeMaterialItem[] {
  if (materialItems !== undefined) return materialItems.map(item => ({ ...item }));
  return material && Object.keys(material).length ? [{ ...material, id: "legacy-material" }] : [];
}

export function materialCompleteness(material: KnowledgeMaterialConfiguration | null | undefined,
  materialItems?: readonly KnowledgeMaterialItem[]): KnowledgeCompletenessSummary {
  const labels: Record<keyof KnowledgeMaterialConfiguration, string> = {
    description: "Description", brandId: "Brand", packSize: "Pack size", minimumOrderQuantity: "Minimum order quantity",
    verificationBeforeDelivery: "Verification before delivery", verificationAfterDelivery: "Verification after delivery",
    leadTime: "Lead time", stockCheckRequired: "Stock check requirement", materialTypeId: "Material type", pricePaise: "Price"
  };
  const items = normalizedMaterialItems(material, materialItems);
  const findings = items.flatMap(item => (Object.keys(labels) as (keyof KnowledgeMaterialConfiguration)[])
    .filter(key => item[key] === undefined || item[key] === null)
    .map(key => ({ code: `MATERIAL_${key.toUpperCase()}_REQUIRED`, sectionKey: "advanced" as const,
      message: `${labels[key]} is required for item ${item.id} before activation.`, blocking: true })));
  if (!items.length) findings.push({ code: "MATERIAL_ITEM_REQUIRED", sectionKey: "advanced",
    message: "Add at least one Material item before activation.", blocking: true });
  const fields = items.length * Object.keys(labels).length;
  return { percentage: fields ? Math.round((fields - findings.length) * 100 / fields) : 0,
    sections: [{ sectionKey: "advanced", state: findings.length ? "needs_attention" : "complete", findings }],
    blockers: findings, warnings: [] };
}
