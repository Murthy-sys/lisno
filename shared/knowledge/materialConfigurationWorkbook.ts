import type { KnowledgeMaterialConfiguration, KnowledgeMaterialItem } from "./knowledgeTypes";

export const MATERIAL_WORKBOOK_MAX_ROWS = 100;
export const MATERIAL_WORKBOOK_HEADER_ROW = 5;
export const MATERIAL_WORKBOOK_MAX_COMMAND_BYTES = 290 * 1024;

export const MATERIAL_WORKBOOK_FIELDS = [
  "description", "brandId", "materialTypeId", "packSize", "minimumOrderQuantity",
  "verificationBeforeDelivery", "verificationAfterDelivery", "leadTime", "stockCheckRequired",
  "packQuantity", "specification"
] as const;

export type MaterialWorkbookField = (typeof MATERIAL_WORKBOOK_FIELDS)[number];
export type MaterialWorkbookValues = {
  [Field in MaterialWorkbookField]?: KnowledgeMaterialConfiguration[Field] | null;
};

export interface MaterialWorkbookRevision {
  readonly revisionId: string;
  readonly expectedVersion: number;
}

export interface MaterialWorkbookExport extends MaterialWorkbookRevision {
  readonly items: readonly (Pick<KnowledgeMaterialItem, "id"> & Pick<KnowledgeMaterialItem, MaterialWorkbookField>)[];
}

export interface MaterialWorkbookRow {
  readonly row: number;
  readonly operation: "add" | "update";
  readonly id?: string;
  readonly values: MaterialWorkbookValues;
}

export interface MaterialWorkbookCommand extends MaterialWorkbookRevision {
  readonly rows: readonly MaterialWorkbookRow[];
}

export interface MaterialWorkbookIssue {
  readonly row: number | null;
  readonly column?: string;
  readonly message: string;
}

export interface MaterialWorkbookPreview {
  readonly issues: readonly MaterialWorkbookIssue[];
  readonly rows?: readonly {
    readonly row: number;
    readonly operation: "add" | "update" | "ignore";
    readonly id?: string;
    readonly description?: string;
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
