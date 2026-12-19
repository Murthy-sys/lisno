import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef } from "react";
import type {
  EstimateItemReview, EstimateItemReviewList, ItemReviewDecision, ItemReviewRequest, ItemReviewWithdrawal
} from "../../../../backend/src/contracts/estimate-item-reviews";
import { ApiError, apiClient } from "../../api/client";
import type { ConfiguredLineDraft } from "./configuredEstimate";

const base = "/estimate-item-reviews";
const estimatePath = (id: string) => `${base}/estimates/${encodeURIComponent(id)}`;
const reviewKey = ["estimate-item-reviews"] as const;
const options = { showGlobalLoader: false };

export function useEstimateItemReviews(actorId: string, estimateId: string, version: number, enabled: boolean) {
  const active = enabled && Boolean(estimateId && actorId);
  const result = useQuery({
    queryKey: [...reviewKey, "estimate", actorId, estimateId, version],
    enabled: active, retry: false, refetchInterval: 30_000,
    queryFn: async ({ signal }) => {
      const list = await apiClient.get<EstimateItemReviewList>(estimatePath(estimateId), { ...options, signal });
      if (!Array.isArray(list?.items) || list.estimateVersion !== version || list.items.some(item => item.estimateId !== estimateId)) {
        throw new Error("Reviews could not be verified for this estimate version. Refresh the estimate to continue.");
      }
      return list;
    }
  });
  return { ...result, estimateId, version, data: active && !result.isError ? result.data : undefined };
}

// The latest review takes precedence. The server checks the saved pricing evidence on every read.
export function temporaryPriceReview(line: ConfiguredLineDraft, items: readonly EstimateItemReview[]) {
  if (line.itemType !== "temporary" || !line.persistedId) return undefined;
  const review = items.find(row => row.kind === "price" && row.lineId === line.persistedId && row.roomId === line.roomId);
  if (review && ((review.mainLineId && review.mainLineId !== line.mainLineId) ||
    (review.price && review.price.revisionId !== line.revisionId))) return { ...review, status: "stale" as const };
  return review;
}

export function isTemporaryPriceApproved(line: ConfiguredLineDraft, items: readonly EstimateItemReview[]) {
  return temporaryPriceReview(line, items)?.status === "approved";
}

export function priceApprovalBlocker(lines: readonly ConfiguredLineDraft[],
  reviews: Pick<ReturnType<typeof useEstimateItemReviews>, "data" | "isError">, needsSave: boolean) {
  const first = lines[0];
  if (!first) return null;
  const label = (line: ConfiguredLineDraft) => line.roomName + " · " + line.mainLineName;
  if (needsSave) return label(first) + " needs price approval. Save the draft to check its review status in Estimate Builder.";
  if (reviews.isError) return "Price approvals could not be verified. Refresh reviews in Estimate Builder.";
  if (!reviews.data) return "Checking price approvals before submission…";
  const { items } = reviews.data;
  const pending: ConfiguredLineDraft[] = [];
  const outstanding: ConfiguredLineDraft[] = [];
  for (const line of lines) {
    if (temporaryPriceReview(line, items)?.status === "pending") pending.push(line);
    else outstanding.push(line);
  }
  const waiting = pending.length === 1 ? label(pending[0]!) + " is awaiting price approval."
    : pending.length > 1 ? pending.length + " items are awaiting price approval." : "";
  if (!outstanding.length) return waiting;
  const action = outstanding.length === 1
    ? label(outstanding[0]!) + " needs price approval. Request it in Estimate Builder."
    : outstanding.length + (pending.length ? " other items" : " items") + " need price approval in Estimate Builder.";
  return [waiting, action].filter(Boolean).join(" ");
}

export const inboxPageSize = 20;
export const useItemReviewInbox = (actorId: string, offset: number) => useQuery({
  queryKey: [...reviewKey, "inbox", actorId, offset],
  enabled: Boolean(actorId), retry: false, refetchInterval: 30_000,
  queryFn: ({ signal }) => apiClient.get<EstimateItemReviewList>(
    `${base}/inbox?limit=${inboxPageSize}&offset=${offset}`, { ...options, signal })
});

type WithoutKey<T> = T extends unknown ? Omit<T, "idempotencyKey"> : never;
type ReviewCommand =
  | { action: "request"; estimateId: string; input: WithoutKey<ItemReviewRequest> }
  | { action: "withdraw"; requestId: string; input: Omit<ItemReviewWithdrawal, "idempotencyKey"> }
  | { action: "decision"; requestId: string; input: Omit<ItemReviewDecision, "idempotencyKey"> };

export function useItemReviewCommand() {
  const client = useQueryClient();
  const pendingKeys = useRef(new Map<string, string>());
  return useMutation({
    mutationFn: async (command: ReviewCommand) => {
      const path = command.action === "request" ? `${estimatePath(command.estimateId)}/requests`
        : `${base}/requests/${encodeURIComponent(command.requestId)}/${command.action}`;
      const fingerprint = JSON.stringify(command);
      const idempotencyKey = pendingKeys.current.get(fingerprint) ?? crypto.randomUUID();
      pendingKeys.current.set(fingerprint, idempotencyKey);
      const result = await apiClient.post<EstimateItemReview>(path, { ...command.input, idempotencyKey }, options);
      pendingKeys.current.delete(fingerprint);
      return result;
    },
    onSettled: () => client.invalidateQueries({ queryKey: reviewKey })
  });
}

export function reviewError(error: unknown) {
  if (error instanceof ApiError && error.status === 409) return "This request or estimate changed. Review the latest version and try again.";
  return error instanceof Error ? error.message : "Unable to verify this review. Refresh and try again.";
}
