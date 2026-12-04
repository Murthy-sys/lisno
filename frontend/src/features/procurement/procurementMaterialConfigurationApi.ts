import { apiClient } from "../../api/client";
import type { MaterialModeDataSource, MaterialModeItem } from "../ai-estimator-knowledge/KnowledgeMaterialModePanel";
import type { KnowledgeBasketListResponse, KnowledgeMainLine, KnowledgeMainLineListResponse, KnowledgeSubBasketListResponse } from "../ai-estimator-knowledge/knowledgeTypes";
import type { KnowledgeMaterialOptionListResponse } from "../../../../shared/knowledge/knowledgeTypes";

const prefix = "/procurement/material-configuration";
const segment = encodeURIComponent;
const keys = ["procurement-material-configuration"] as const;
const itemKey = (id: string) => [...keys, "main-line", id] as const;
const itemPath = (id: string) => `${prefix}/main-lines/${segment(id)}`;

export const procurementMaterialKeys = {
  baskets: [...keys, "baskets"] as const,
  subBaskets: (id: string) => [...keys, "sub-baskets", id] as const,
  mainLines: (basketId: string, subBasketId: string | null) =>
    [...keys, "main-lines", basketId, subBasketId] as const,
  item: itemKey
};

const query = (offset: number, params: Record<string, string> = {}) =>
  new URLSearchParams({ limit: "30", offset: String(offset), ...params });

export const procurementMaterialApi = {
  baskets: (offset: number) => apiClient.get<KnowledgeBasketListResponse>(`${prefix}/baskets?${query(offset, { status: "active" })}`),
  subBaskets: (id: string, offset: number) => apiClient.get<KnowledgeSubBasketListResponse>(
    `${prefix}/baskets/${segment(id)}/sub-baskets?${query(offset)}`
  ),
  mainLines: (basketId: string, subBasketId: string | null, offset: number) => apiClient.get<KnowledgeMainLineListResponse>(
    `${prefix}/baskets/${segment(basketId)}/main-lines?${query(offset, subBasketId ? { subBasketId } : { ungrouped: "true" })}`
  )
};

interface ProcurementMaterialDetail extends MaterialModeItem, Pick<KnowledgeMainLine, "name" | "status"> {}

export const procurementMaterialDataSource = {
  itemKey,
  getItem: id => apiClient.get<ProcurementMaterialDetail>(itemPath(id)),
  save: (id, revisionId, input) => apiClient.put<ProcurementMaterialDetail>(`${itemPath(id)}/revisions/${segment(revisionId)}/material-configuration`, input),
  listOptions: ({ kind, mainLineId }) => apiClient.get<KnowledgeMaterialOptionListResponse>(
    `${prefix}/material-options?${new URLSearchParams({ kind, ...(mainLineId ? { mainLineId } : {}) })}`
  ),
  createOption: input => apiClient.post(`${prefix}/material-options`, input)
} satisfies MaterialModeDataSource;
