import { apiClient } from "../../api/client";

export type MaterialMasterKind = "material_category" | "material_type";

export interface MaterialMasterOption {
  readonly id: string;
  readonly kind: MaterialMasterKind;
  readonly name: string;
  readonly categoryId?: string;
  readonly active: boolean;
  readonly displayOrder: number;
  readonly version: number;
}

export interface MaterialMasterPage {
  readonly items: readonly MaterialMasterOption[];
  readonly nextOffset: number | null;
  readonly selected?: MaterialMasterOption;
}

export interface MaterialMasterQuery {
  readonly kind: MaterialMasterKind;
  readonly categoryId?: string;
  readonly q?: string;
  readonly offset?: number;
  readonly limit?: number;
  readonly selectedId?: string;
  readonly includeInactive?: boolean;
  readonly includeUnlinked?: boolean;
}

export interface MaterialMasterCreate {
  readonly kind: MaterialMasterKind;
  readonly name: string;
  readonly categoryId?: string;
}

export type MaterialMasterUpdate = Partial<Pick<MaterialMasterOption, "name" | "categoryId" | "active" | "displayOrder">> &
  { readonly expectedVersion: number };

export const materialMasterKeys = {
  all: ["procurement-material-master-options"] as const,
  selected: (kind: MaterialMasterKind, id?: string) => [...materialMasterKeys.all, "selected", kind, id] as const,
  search: (kind: MaterialMasterKind, categoryId: string | undefined, q: string | undefined, includeInactive = false) =>
    [...materialMasterKeys.all, "search", kind, categoryId, q, includeInactive] as const
};

const path = "/procurement/material-configuration/master-options";

export const materialMasterApi = {
  list: (input: MaterialMasterQuery, signal?: AbortSignal) => {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(input)) if (value !== undefined) params.set(key, String(value));
    return apiClient.get<MaterialMasterPage>(`${path}?${params}`, { signal, showGlobalLoader: false });
  },
  create: (input: MaterialMasterCreate) => apiClient.post<MaterialMasterOption>(path, input, { showGlobalLoader: false }),
  update: (id: string, input: MaterialMasterUpdate) =>
    apiClient.patch<MaterialMasterOption>(`${path}/${encodeURIComponent(id)}`, input, { showGlobalLoader: false })
};
