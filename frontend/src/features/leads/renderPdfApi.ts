import { apiClient } from "../../api/client";
import type { OriginalRenderReview } from "../../api/types";
import { estimateDesignKeys } from "./estimateDesignApi";

export const clientRenderReviewScope = (estimateId: string) =>
  [...estimateDesignKeys.all, "client-render", estimateId] as const;
export const clientRenderReviewKey = (estimateId: string, actorId: string, version: number) =>
  [...clientRenderReviewScope(estimateId), actorId, version] as const;

export const getClientRenderReview = (estimateId: string) =>
  apiClient.get<OriginalRenderReview | null>(
    `/client/estimates/${encodeURIComponent(estimateId)}/design-render`, { showGlobalLoader: false }
  );

export const downloadClientRenderPdf = (roundId: string, signal: AbortSignal) =>
  apiClient.getBlob(`/client/design-render-rounds/${encodeURIComponent(roundId)}/pdf`, { signal, showGlobalLoader: false });

export const downloadDesignerRenderPdf = (uploadId: string, signal: AbortSignal) =>
  apiClient.getBlob(`/estimate-design-uploads/${encodeURIComponent(uploadId)}/render-pdf`, { signal, showGlobalLoader: false });

export const downloadDesignerReviewedRenderPdf = (roundId: string, signal: AbortSignal) =>
  apiClient.getBlob(`/design-render-rounds/${encodeURIComponent(roundId)}/pdf`, { signal, showGlobalLoader: false });

export const sendRenderPdf = (estimateId: string, uploadId: string, expectedDesignPlanVersion: number) =>
  apiClient.post<{ roundId: string; designPlanVersion: number; deliveryStatus: "queued" | "sending" | "sent" | "failed" | "disabled" }>(
    `/estimates/${encodeURIComponent(estimateId)}/design-renders/send`, { uploadId, expectedDesignPlanVersion },
    { showGlobalLoader: false }
  );

export type RenderPdfDecision = { decision: "approve" } | { decision: "request_changes"; note: string };

export const decideRenderPdf = (roundId: string, command: RenderPdfDecision) =>
  apiClient.post<unknown>(`/client/design-render-rounds/${encodeURIComponent(roundId)}/decision`, command, { showGlobalLoader: false });
