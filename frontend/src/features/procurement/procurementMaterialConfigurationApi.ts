import type { QueryClient } from "@tanstack/react-query";
import { apiClient } from "../../api/client";
import type { MaterialNameOption, MaterialUnitOption } from "../../../../shared/knowledge/materialDetails";
import type { MaterialDetailsDataSource } from "../ai-estimator-knowledge/KnowledgeMaterialDetails";
import type { MaterialModeDataSource, MaterialModeItem } from "../ai-estimator-knowledge/KnowledgeMaterialModePanel";
import type { KnowledgeBasketListResponse, KnowledgeMaster, KnowledgeMainLine, KnowledgeMainLineListResponse, KnowledgeSubBasketListResponse } from "../ai-estimator-knowledge/knowledgeTypes";
import type { KnowledgeMaterialOptionListResponse } from "../../../../shared/knowledge/knowledgeTypes";
import type { MaterialConsumptionRule, MaterialSpecificationList } from "../../../../shared/knowledge/materialConfigurationEngine";
import type { MaterialVendorPriceList, MaterialVendorPriceUpsert } from "../../../../shared/knowledge/materialVendorPricing";
import { leadKeys } from "../leads/leadsApi";
import { procurementBasketKeys } from "./procurementBasketApi";

const prefix = "/procurement/material-configuration";
const segment = encodeURIComponent;
const keys = ["procurement-material-configuration"] as const;
const itemKey = (id: string) => [...keys, "main-line", id] as const;
const itemPath = (id: string) => `${prefix}/main-lines/${segment(id)}`;
const specificationsPath = (id: string) => `${prefix}/material-types/${segment(id)}/specifications`;
const vendorPricesPath = (id: string, itemId: string) => `${itemPath(id)}/material-items/${segment(itemId)}/vendor-prices`;

export const procurementMaterialKeys = {
  baskets: [...keys, "baskets"] as const,
  subBaskets: (id: string) => [...keys, "sub-baskets", id] as const,
  mainLines: (basketId: string, subBasketId: string | null) =>
    [...keys, "main-lines", basketId, subBasketId] as const,
  items: [...keys, "main-line"] as const,
  item: itemKey,
  vendorPrices: (id: string, itemId: string) => [...keys, "vendor-prices", id, itemId] as const
};

const query = (offset: number, params: Record<string, string> = {}) =>
  new URLSearchParams({ limit: "30", offset: String(offset), ...params });

export async function invalidateMaterialDemandConsumers(client: QueryClient) {
  await Promise.all([
    client.invalidateQueries({ queryKey: procurementBasketKeys.details() }),
    client.invalidateQueries({
      queryKey: leadKeys.all,
      predicate: ({ queryKey }) => queryKey.length === 3 && queryKey[2] === "estimate"
    })
  ]);
}

export const procurementMaterialApi = {
  baskets: (offset: number) => apiClient.get<KnowledgeBasketListResponse & { materialWorkbookEnabled?: boolean }>(`${prefix}/baskets?${query(offset, { status: "active" })}`),
  subBaskets: (id: string, offset: number) => apiClient.get<KnowledgeSubBasketListResponse>(
    `${prefix}/baskets/${segment(id)}/sub-baskets?${query(offset)}`
  ),
  mainLines: (basketId: string, subBasketId: string | null, offset: number) => apiClient.get<KnowledgeMainLineListResponse>(
    `${prefix}/baskets/${segment(basketId)}/main-lines?${query(offset, subBasketId ? { subBasketId } : { ungrouped: "true" })}`
  ),
  saveConsumption: (id: string, revisionId: string, itemId: string, expectedVersion: number, consumption: MaterialConsumptionRule | null) =>
    apiClient.put<ProcurementMaterialDetail>(
      `${itemPath(id)}/revisions/${segment(revisionId)}/material-items/${segment(itemId)}/consumption`,
      { expectedVersion, consumption }
    ),
  vendorPrices: (id: string, itemId: string) =>
    apiClient.get<MaterialVendorPriceList>(vendorPricesPath(id, itemId)),
  saveVendorPrice: (id: string, itemId: string, command: MaterialVendorPriceUpsert) =>
    apiClient.put<MaterialVendorPriceList>(vendorPricesPath(id, itemId), command)
};

type ProcurementMaterialRevision = NonNullable<MaterialModeItem["activeRevision"]> & { readonly workUomId?: string | null; readonly workUomLabel?: string | null };

export interface ProcurementMaterialDetail extends MaterialModeItem, Pick<KnowledgeMainLine, "name" | "status"> {
  readonly materialEngineEnabled?: boolean;
  readonly activeRevision: ProcurementMaterialRevision | null;
  readonly draftRevision: ProcurementMaterialRevision | null;
}

export const procurementMaterialDetailsDataSource: MaterialDetailsDataSource = {
  key: [...keys, "catalogue"],
  names: (filters = {}) => {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(filters)) if (value) query.set(key, value);
    const suffix = query.size ? `?${query}` : "";
    return apiClient.get<{ items: readonly MaterialNameOption[] }>(`${prefix}/material-names${suffix}`);
  },
  units: () => apiClient.get<{ items: readonly MaterialUnitOption[] }>(`${prefix}/units`),
  createUnit: input => apiClient.post<KnowledgeMaster>(`${prefix}/units`, input),
  createName: input => apiClient.post<MaterialNameOption>(`${prefix}/material-names`, input),
  upload: (id, file) => {
    const payload = new FormData();
    payload.append("file", file);
    return apiClient.postMultipart(`${itemPath(id)}/attachments`, payload, { showGlobalLoader: false });
  },
  download: (id, attachmentId) => apiClient.getBlob(`${itemPath(id)}/attachments/${segment(attachmentId)}`, { showGlobalLoader: false })
};

export const procurementMaterialDataSource = {
  itemKey,
  details: procurementMaterialDetailsDataSource,
  getItem: id => apiClient.get<ProcurementMaterialDetail>(itemPath(id)),
  save: (id, revisionId, input) => apiClient.put<ProcurementMaterialDetail>(`${itemPath(id)}/revisions/${segment(revisionId)}/material-configuration`, input),
  listOptions: ({ kind, mainLineId }) => apiClient.get<KnowledgeMaterialOptionListResponse>(
    `${prefix}/material-options?${new URLSearchParams({ kind, ...(mainLineId ? { mainLineId } : {}) })}`
  ),
  createOption: input => apiClient.post(`${prefix}/material-options`, input),
  invalidateConsumers: invalidateMaterialDemandConsumers,
  specifications: {
    queryKey: id => [...keys, "material-type-specifications", id],
    list: id => apiClient.get<MaterialSpecificationList>(specificationsPath(id)),
    write: (id, command) => apiClient.post<MaterialSpecificationList>(specificationsPath(id), command),
    rename: (id, expectedName, newName) => apiClient.patch(`${prefix}/material-types/${segment(id)}`, { expectedName, newName })
  }
} satisfies MaterialModeDataSource;
