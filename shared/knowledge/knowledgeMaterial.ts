import type { KnowledgeMaterialConfiguration, KnowledgeMaterialItem } from "./knowledgeTypes";

export const KNOWLEDGE_MATERIAL_ITEM_LIMIT = 100;

/** Presentation only. Historical digest verification must use the raw stored revision. */
export function normalizeKnowledgeMaterialItems(revision: {
  readonly materialItems?: readonly KnowledgeMaterialItem[];
  readonly material?: KnowledgeMaterialConfiguration | null;
}): readonly KnowledgeMaterialItem[] {
  if (revision.materialItems !== undefined) return revision.materialItems;
  if (!revision.material || Object.keys(revision.material).length === 0) return [];
  return [{ ...revision.material, id: "legacy-material" }];
}
