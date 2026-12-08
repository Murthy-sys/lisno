import { z } from "zod";

export const MATERIAL_MASTER_OPTION_KINDS = ["material_category", "material_type"] as const;

const kind = z.enum(MATERIAL_MASTER_OPTION_KINDS);
const name = z.string().trim().min(1).max(200);
const id = z.string().min(1).max(160).regex(/^[A-Za-z0-9][A-Za-z0-9_.:-]*$/u);
const displayOrder = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
const querySwitch = z.enum(["true", "false"]).transform(value => value === "true").optional();
const numericQuery = (minimum: number, maximum: number) => z.string().regex(/^(0|[1-9]\d*)$/u)
  .transform(Number).pipe(z.number().int().min(minimum).max(maximum)).optional();

export const materialMasterOptionSearchSchema = z.object({
  kind,
  categoryId: id.optional(),
  q: z.string().trim().max(200).optional(),
  offset: numericQuery(0, 1_000_000),
  limit: numericQuery(1, 100),
  selectedId: id.optional(),
  includeInactive: querySwitch,
  includeUnlinked: querySwitch
}).strict();

export const materialMasterOptionCreateSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("material_category"), name, displayOrder: displayOrder.optional() }).strict(),
  z.object({ kind: z.literal("material_type"), name, categoryId: id, displayOrder: displayOrder.optional() }).strict()
]);

export const materialMasterOptionUpdateSchema = z.object({
  expectedVersion: z.number().int().min(1).max(Number.MAX_SAFE_INTEGER - 1),
  name: name.optional(),
  categoryId: id.optional(),
  active: z.boolean().optional(),
  displayOrder: displayOrder.optional()
}).strict().refine(input => [input.name, input.categoryId, input.active, input.displayOrder].some(value => value !== undefined),
  "Change at least one master option setting.");

export type MaterialMasterOptionKind = (typeof MATERIAL_MASTER_OPTION_KINDS)[number];
export type MaterialMasterOptionSearch = z.output<typeof materialMasterOptionSearchSchema>;
export type MaterialMasterOptionCreate = z.infer<typeof materialMasterOptionCreateSchema>;
export type MaterialMasterOptionUpdate = z.infer<typeof materialMasterOptionUpdateSchema>;

export interface MaterialMasterOption {
  id: string;
  kind: MaterialMasterOptionKind;
  name: string;
  categoryId?: string;
  active: boolean;
  displayOrder: number;
  version: number;
}

export interface MaterialMasterOptionPage {
  items: MaterialMasterOption[];
  nextOffset: number | null;
  selected?: MaterialMasterOption;
}
