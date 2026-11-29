import type { CancelCustomCostingRequestInput, DecideCustomCostingRequestInput, DecideCustomCostInput, RequestCustomCostingInput, SaveCustomCostDraftInput } from "../../../../shared/estimation/estimateCustomCosting";
import type { RequestScope } from "../../contracts/http";
import type { MobileRuntime } from "../../runtime/createRuntime";
import { privateQueryKey } from "../../core/query/queryClient";
import { parseCustomCostingInbox, parseCustomCostingInboxItem, parseCustomCostingRequest, parseCustomCostingSuggestions, parseCustomCostingWorkspace } from "./customCostingModel";
type Scope = Pick<RequestScope, "environmentId" | "userId">;
const enc = encodeURIComponent;
const path = (estimateId: string) => `/estimates/${enc(estimateId)}/custom-costing`;
export const customCostingKeys = {
  all: (scope: Scope) => privateQueryKey(scope, "estimates", "custom-costing"),
  workspace: (scope: Scope, estimateId: string) => privateQueryKey(scope, "estimates", "custom-costing", "workspace", estimateId),
  suggestions: (scope: Scope, estimateId: string, search: string, offset: number) => privateQueryKey(scope, "estimates", "custom-costing", "suggestions", estimateId, search, offset),
  inbox: (scope: Scope, offset: number) => privateQueryKey(scope, "estimates", "custom-costing", "inbox", offset)
};
export async function getCustomCosting(runtime: MobileRuntime, estimateId: string, signal?: AbortSignal) {
  return parseCustomCostingWorkspace(await runtime.api.authenticated.get(path(estimateId), { signal }), estimateId);
}
export async function getCustomCostingSuggestions(runtime: MobileRuntime, estimateId: string, search: string, offset: number, signal?: AbortSignal) {
  const query = new URLSearchParams({ search, limit: "20", offset: String(offset) });
  return parseCustomCostingSuggestions(await runtime.api.authenticated.get(`${path(estimateId)}/designer-suggestions?${query}`, { signal }), estimateId);
}
export async function requestCustomCosting(runtime: MobileRuntime, estimateId: string, input: RequestCustomCostingInput) {
  return parseCustomCostingRequest(await runtime.api.authenticated.post(`${path(estimateId)}/requests`, input), estimateId);
}
export async function cancelCustomCostingRequest(runtime: MobileRuntime, estimateId: string, requestId: string, input: CancelCustomCostingRequestInput) {
  return parseCustomCostingRequest(await runtime.api.authenticated.post(`${path(estimateId)}/requests/${enc(requestId)}/cancel`, input), estimateId, requestId);
}
export async function getCustomCostingInbox(runtime: MobileRuntime, offset: number, signal?: AbortSignal) {
  return parseCustomCostingInbox(await runtime.api.authenticated.get(`/designer/custom-costing-requests?limit=20&offset=${offset}`, { signal }));
}
export async function decideCustomCostingRequest(runtime: MobileRuntime, requestId: string, input: DecideCustomCostingRequestInput) {
  return parseCustomCostingInboxItem(await runtime.api.authenticated.post(`/designer/custom-costing-requests/${enc(requestId)}/decision`, input), requestId);
}
export async function saveCustomCostDraft(runtime: MobileRuntime, estimateId: string, lineId: string, input: SaveCustomCostDraftInput) {
  return parseCustomCostingWorkspace(await runtime.api.authenticated.put(`${path(estimateId)}/lines/${enc(lineId)}`, input), estimateId);
}
export async function decideCustomCost(runtime: MobileRuntime, estimateId: string, lineId: string, input: DecideCustomCostInput) {
  return parseCustomCostingWorkspace(await runtime.api.authenticated.post(`${path(estimateId)}/lines/${enc(lineId)}/decision`, input), estimateId);
}
