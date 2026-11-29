import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { ApiError, apiClient } from "../../api/client";
import { useAuth } from "../../auth/AuthProvider";
import type {
  CustomCostingWorkspace, CustomCostingSuggestions, CustomCostingRequest,
  CustomCostingInboxPage, CustomCostingInboxItem, RequestCustomCostingInput,
  CancelCustomCostingRequestInput, DecideCustomCostingRequestInput,
  SaveCustomCostDraftInput, DecideCustomCostInput, CustomCostingHistoryPage, CustomCostingHistoryQuery
} from "../../../../shared/estimation/estimateCustomCosting";

export const customCostingKeys = {
  all: ["estimate-custom-costing"] as const,
  workspace: (estimateId: string, actor: string) => ["estimate-custom-costing", "workspace", estimateId, actor] as const,
  suggestions: (estimateId: string, actor: string, search: string, offset: number) => ["estimate-custom-costing", "suggestions", estimateId, actor, search, offset] as const,
  inbox: (actor: string, offset: number, status: string) => ["estimate-custom-costing", "inbox", actor, offset, status] as const,
  history: (actor: string, offset: number, action: string) => ["estimate-custom-costing", "history", actor, offset, action] as const
};
export const customCostingPageSize = 20;
export const customCostingActor = (auth: ReturnType<typeof useAuth>) => `${auth.user?.id}:${auth.user?.role}:${auth.reviewSession?.id ?? ""}`;
export const costingDenied = (error: unknown) => error instanceof ApiError && [401, 403, 404].includes(error.status);
const path = (estimateId: string) => `/estimates/${encodeURIComponent(estimateId)}/custom-costing`;
function workspaceResponse(data: CustomCostingWorkspace, estimateId: string) {
  if (!data || data.estimateId !== estimateId || !Array.isArray(data.lines) || !Array.isArray(data.requests) ||
      typeof data.readyToSend !== "boolean" || !Number.isSafeInteger(data.estimateVersion)) {
    throw new ApiError(502, "CUSTOM_COSTING_RESPONSE_INVALID", "Custom item costing details could not be verified. Refresh to try again.");
  }
  return data;
}
export const getCustomCosting = async (estimateId: string) => workspaceResponse(await apiClient.get<CustomCostingWorkspace>(path(estimateId), { showGlobalLoader: false }), estimateId);
export async function getCustomCostingSuggestions(estimateId: string, search: string, offset: number) {
  const data = await apiClient.get<CustomCostingSuggestions>(`${path(estimateId)}/designer-suggestions?${new URLSearchParams({ search, offset: String(offset), limit: String(customCostingPageSize) })}`, { showGlobalLoader: false });
  if (!data || data.estimateId !== estimateId || !Array.isArray(data.items) || !Array.isArray(data.pendingRequests)) throw new ApiError(502, "CUSTOM_COSTING_RESPONSE_INVALID", "Designer suggestions could not be verified.");
  return data;
}
export const getCustomCostingInbox = (offset: number, status = "") => apiClient.get<CustomCostingInboxPage>(`/designer/custom-costing-requests?${new URLSearchParams({ offset: String(offset), limit: String(customCostingPageSize), ...(status ? { status } : {}) })}`, { showGlobalLoader: false });

export async function getCustomCostingHistory(offset: number, action?: CustomCostingHistoryQuery["action"]) {
  const data = await apiClient.get<CustomCostingHistoryPage>(`/designer/custom-costing-history?${new URLSearchParams({ offset: String(offset), limit: String(customCostingPageSize), ...(action ? { action } : {}) })}`, { showGlobalLoader: false });
  if (!data || !Array.isArray(data.items) || !data.pagination || !Number.isSafeInteger(data.pagination.total) ||
      !Number.isSafeInteger(data.pagination.offset) || !Number.isSafeInteger(data.pagination.limit) || typeof data.pagination.hasMore !== "boolean" ||
      data.items.some(item => !item || typeof item.id !== "string" || !item.latestDecision || !Array.isArray(item.revisions) || item.revisions.length === 0 ||
        !["approved", "changes_requested"].includes(item.latestDecision.action) || item.revisions[0]?.id !== item.latestDecision.id)) {
    throw new ApiError(502, "CUSTOM_COSTING_RESPONSE_INVALID", "Cost approval history could not be verified. Refresh to try again.");
  }
  return data;
}

export type CustomCostingCommand =
  | { kind: "request"; estimateId: string; input: RequestCustomCostingInput }
  | { kind: "cancel"; estimateId: string; requestId: string; input: CancelCustomCostingRequestInput }
  | { kind: "assignment"; requestId: string; input: DecideCustomCostingRequestInput }
  | { kind: "save"; estimateId: string; lineId: string; input: SaveCustomCostDraftInput }
  | { kind: "decision"; estimateId: string; lineId: string; input: DecideCustomCostInput };

async function execute(command: CustomCostingCommand): Promise<CustomCostingWorkspace | CustomCostingRequest | CustomCostingInboxItem> {
  switch (command.kind) {
    case "request": return apiClient.post<CustomCostingRequest>(`${path(command.estimateId)}/requests`, command.input, { showGlobalLoader: false });
    case "cancel": return apiClient.post<CustomCostingRequest>(`${path(command.estimateId)}/requests/${encodeURIComponent(command.requestId)}/cancel`, command.input, { showGlobalLoader: false });
    case "assignment": return apiClient.post<CustomCostingInboxItem>(`/designer/custom-costing-requests/${encodeURIComponent(command.requestId)}/decision`, command.input, { showGlobalLoader: false });
    case "save": return workspaceResponse(await apiClient.put<CustomCostingWorkspace>(`${path(command.estimateId)}/lines/${encodeURIComponent(command.lineId)}`, command.input, { showGlobalLoader: false }), command.estimateId);
    case "decision": return workspaceResponse(await apiClient.post<CustomCostingWorkspace>(`${path(command.estimateId)}/lines/${encodeURIComponent(command.lineId)}/decision`, command.input, { showGlobalLoader: false }), command.estimateId);
  }
}

export async function refreshCustomCosting(client: QueryClient) {
  await Promise.all([customCostingKeys.all, ["leads"], ["quotation"], ["estimates"], ["client", "estimates"], ["estimate-collaboration"], ["admin-projects"]]
    .map(queryKey => client.invalidateQueries({ queryKey })));
}

export function useCustomCostingWorkspace(estimateId: string | undefined, enabled = true) {
  const auth = useAuth();
  const actor = customCostingActor(auth);
  return useQuery({ queryKey: customCostingKeys.workspace(estimateId ?? "", actor), queryFn: () => getCustomCosting(estimateId!), enabled: enabled && Boolean(estimateId), retry: false, refetchOnWindowFocus: true });
}

/** An uncertain response keeps the exact command available and locks new writes. */
export function useCustomCostingCommand() {
  const auth = useAuth();
  const actor = customCostingActor(auth);
  const client = useQueryClient();
  const [unconfirmed, setUnconfirmed] = useState<CustomCostingCommand | null>(null);
  const scope = useRef(actor);
  scope.current = actor;
  const mutation = useMutation({ mutationFn: execute,
    onSuccess: async (result) => {
      if (scope.current !== actor) return;
      setUnconfirmed(null);
      if ("lines" in result) client.setQueryData(customCostingKeys.workspace(result.estimateId, actor), result);
      await refreshCustomCosting(client);
    },
    onError: async (error, command) => {
      if (scope.current !== actor) return;
      if (!(error instanceof ApiError) || error.status >= 500 || error.status === 408) setUnconfirmed(command);
      else if (costingDenied(error)) await refreshCustomCosting(client);
    }
  });
  const conflict = mutation.error instanceof ApiError && mutation.error.status === 409;
  return { ...mutation, unconfirmed, conflict,
    blocked: mutation.isPending || Boolean(unconfirmed) || conflict,
    retry: () => { if (unconfirmed) mutation.mutate(unconfirmed); },
    clearFailure: () => { if (!unconfirmed) mutation.reset(); }
  };
}
