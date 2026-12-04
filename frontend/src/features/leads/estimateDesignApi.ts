import { apiClient } from "../../api/client";
import type { ClassifyDesignLayoutCommand, DesignLayoutType } from "../../../../shared/projects/designLayoutRequirements";
import type {
  AnnotationDocumentV1,
  CropRect,
  EstimateDesignAnnotationDraft,
  EstimateDesignClientWorkspace,
  EstimateDesignDrawingUpdate,
  EstimateDesignReplacementResult,
  EstimateDesignRevision,
  EstimateDesignUpload,
  EstimateDesignWorkspace,
  EstimatePlanAnnotationDraft,
  EstimatePlanChangeRequest,
  EstimatePlanChangeRequestDetail,
  EstimatePlanChangeRequestQueueItem,
  EstimatePlanClientWorkspace
} from "../../api/types";
import type { PlanDocumentWorkspace } from "../../api/types";

export const planDocumentKeys = {
  all: ["estimate-plan-documents"] as const,
  staff: (estimateId: string) => ["estimate-plan-documents", estimateId, "draft"] as const,
  published: (estimateId: string, roundId: string) => ["estimate-plan-documents", estimateId, "published", roundId] as const
};

export const getPlanDocuments = (estimateId: string) => apiClient.get<PlanDocumentWorkspace>(
  `/estimates/${encodeURIComponent(estimateId)}/design-plan-documents`, { showGlobalLoader: false }
);
export const preparePlanDocuments = (estimateId: string, expectedManifestHash: string) => apiClient.post<PlanDocumentWorkspace>(
  `/estimates/${encodeURIComponent(estimateId)}/design-plan-documents/prepare`, { expectedManifestHash }, { showGlobalLoader: false }
);
export const getPublishedPlanDocuments = (estimateId: string, roundId: string) => apiClient.get<PlanDocumentWorkspace>(
  `/client/estimates/${encodeURIComponent(estimateId)}/design-plan-documents?roundId=${encodeURIComponent(roundId)}`, { showGlobalLoader: false }
);
export const downloadPlanDocument = (url: string) => apiClient.getBlob(url, { showGlobalLoader: false });

export const estimateDesignKeys = {
  all: ["estimate-designs"] as const,
  workspace: (estimateId: string) => [...estimateDesignKeys.all, estimateId] as const,
  clientWorkspace: (estimateId: string) =>
    ["client", "estimate-designs", estimateId] as const,
  clientPlanWorkspace: (estimateId: string) =>
    ["client", "estimate-plan-review", estimateId] as const
};

export const estimatePlanChangeRequestKeys = {
  all: ["estimate-plan-change-requests"] as const,
  queue: (estimateId?: string) => ["estimate-plan-change-requests", estimateId ?? "assigned"] as const,
  detail: (requestId: string) => ["estimate-plan-change-request", requestId] as const
};

export const getEstimateDesignWorkspace = (estimateId: string) =>
  apiClient.get<EstimateDesignWorkspace>(
    `/estimates/${encodeURIComponent(estimateId)}/design-uploads`,
    { showGlobalLoader: false }
  );

export const startDesignRenders = (estimateId: string, expectedDesignPlanVersion: number) =>
  apiClient.post<{ designPlanVersion: number }>(
    `/estimates/${encodeURIComponent(estimateId)}/design-renders/start`,
    { expectedDesignPlanVersion },
    { showGlobalLoader: false }
  );

export function uploadEstimateDesign(
  estimateId: string,
  file: File,
  onProgress: (percent: number) => void = () => {},
  layoutType?: DesignLayoutType
): Promise<EstimateDesignUpload> {
  const body = new FormData();
  body.append("file", file);
  if (layoutType) body.append("layoutType", layoutType);
  return apiClient.postMultipartWithProgress<EstimateDesignUpload>(
    `/estimates/${encodeURIComponent(estimateId)}/design-uploads`,
    body,
    onProgress,
    { showGlobalLoader: false }
  );
}

export const classifyEstimateDesignUpload = (uploadId: string, input: ClassifyDesignLayoutCommand) =>
  apiClient.patch<EstimateDesignUpload>(
    `/estimate-design-uploads/${encodeURIComponent(uploadId)}/layout-type`, input, { showGlobalLoader: false }
  );

export const editEstimateDrawing = (
  drawingId: string,
  input: {
    version: number;
    displayTitle?: string;
    roomId?: string;
    scopeSectionId?: string;
    crop?: CropRect;
    verified?: boolean;
  }
) => apiClient.patch<EstimateDesignDrawingUpdate>(
  `/estimate-design-drawings/${encodeURIComponent(drawingId)}`,
  input
);

export const assignEstimateDrawingItem = (
  drawingId: string,
  input: {
    version: number;
    roomId: string;
    catalogueId: string;
  }
) => apiClient.put<EstimateDesignDrawingUpdate>(
  `/estimate-design-drawings/${encodeURIComponent(drawingId)}/estimate-item`,
  input
);

export const createManualEstimateDrawing = (
  pageId: string,
  input: {
    displayTitle: string;
    roomId: string;
    catalogueId: string;
    crop: CropRect;
  }
) => apiClient.post<EstimateDesignDrawingUpdate>(
  `/estimate-design-source-pages/${encodeURIComponent(pageId)}/drawings`,
  input
);

export function replaceEstimateDrawing(drawingId: string, version: number, file: File) {
  const body = new FormData();
  body.append("version", String(version));
  body.append("file", file);
  return apiClient.postMultipart<EstimateDesignReplacementResult>(
    `/estimate-design-drawings/${encodeURIComponent(drawingId)}/replacement`,
    body
  );
}

export function uploadEstimatePlanRequestReplacement(
  requestId: string,
  input: {
    version: number;
    idempotencyKey: string;
    file: File;
    onProgress?: (percent: number) => void;
  }
) {
  const body = new FormData();
  body.append("version", String(input.version));
  body.append("idempotencyKey", input.idempotencyKey);
  body.append("file", input.file);
  return apiClient.postMultipartWithProgress<EstimateDesignUpload>(
    `/estimate-plan-change-requests/${encodeURIComponent(requestId)}/replacement-upload`,
    body,
    input.onProgress ?? (() => {}),
    { showGlobalLoader: false }
  );
}

export const retryEstimateDesignUpload = (uploadId: string) => apiClient.post<EstimateDesignUpload>(
  `/estimate-design-uploads/${encodeURIComponent(uploadId)}/retry`
);

export const removeEstimateDesignUpload = (uploadId: string) => apiClient.delete<{ id: string; deleted: true }>(
  `/estimate-design-uploads/${encodeURIComponent(uploadId)}`,
  undefined,
  { showGlobalLoader: false }
);

export const removeEstimateDrawing = (drawingId: string, version: number) => apiClient.delete<{ id: string; active: false }>(
  `/estimate-design-drawings/${encodeURIComponent(drawingId)}`,
  { version }
);

export const submitEstimateDrawings = (estimateId: string) =>
  apiClient.post<{
    submittedCount: number;
    reviewRoundId?: string | null;
    designPlanVersion?: number | null;
    deliveryStatus?: "queued" | "sending" | "sent" | "failed" | "disabled";
  }>(
    `/estimates/${encodeURIComponent(estimateId)}/design-drawings/submit`
  );

export const getClientEstimateDrawings = (estimateId: string) =>
  apiClient.get<EstimateDesignClientWorkspace>(
    `/client/estimates/${encodeURIComponent(estimateId)}/design-drawings`
  );

export const saveClientDrawingAnnotationDraft = (
  revisionId: string,
  version: number,
  annotations: AnnotationDocumentV1
) => apiClient.put<EstimateDesignAnnotationDraft>(
  `/client/estimate-design-revisions/${encodeURIComponent(revisionId)}/annotation-draft`,
  { version, annotations }
);

export function decideClientDrawing(
  revisionId: string,
  input:
    | { version: number; decision: "approve" }
    | {
        version: number;
        decision: "request_changes";
        summary: string;
        annotations: AnnotationDocumentV1;
      }
) {
  return apiClient.post<EstimateDesignRevision>(
    `/client/estimate-design-revisions/${encodeURIComponent(revisionId)}/decision`,
    input
  );
}

export const estimateDesignSourcePageImageUrl = (pageId: string) =>
  `/estimate-design-source-pages/${encodeURIComponent(pageId)}/image`;

export const estimateDesignRevisionImageUrl = (revisionId: string) =>
  `/estimate-design-revisions/${encodeURIComponent(revisionId)}/image`;

export const getClientPlanWorkspace = (estimateId: string) =>
  apiClient.get<EstimatePlanClientWorkspace>(`/client/estimates/${encodeURIComponent(estimateId)}/plan-review`);

export const clientPlanThumbnailUrl = (pageId: string) =>
  `/client/estimate-plan-pages/${encodeURIComponent(pageId)}/thumbnail`;

export const clientPlanCurrentImageUrl = (pageId: string) =>
  `/client/estimate-plan-pages/${encodeURIComponent(pageId)}/current-image`;

export const saveClientPlanDraft = (pageId: string, version: number, annotations: AnnotationDocumentV1, reviewRoundId?: string | null) =>
  apiClient.put<EstimatePlanAnnotationDraft>(`/client/estimate-plan-pages/${encodeURIComponent(pageId)}/annotation-draft`, { version, annotations, reviewRoundId: reviewRoundId ?? undefined });

export const previewClientPlanTargets = (pageId: string, annotations: AnnotationDocumentV1, reviewRoundId?: string | null) =>
  apiClient.post<{ pageRevisionNumber: number; targets: Array<{ drawingId: string; title: string; reason: "anchor_inside" | "area_overlap" }>; snapshotToken: string }>(`/client/estimate-plan-pages/${encodeURIComponent(pageId)}/target-preview`, { annotations, reviewRoundId: reviewRoundId ?? undefined });

export const submitClientPlanChangeRequest = (pageId: string, input: {
  reviewRoundId?: string | null;
  version: number; summary: string; annotations: AnnotationDocumentV1;
  targetDrawingIds: string[]; snapshotToken: string; idempotencyKey: string;
}) => apiClient.post<EstimatePlanChangeRequest>(`/client/estimate-plan-pages/${encodeURIComponent(pageId)}/change-requests`, input);

export const updateClientPlanChangeRequest = (requestId: string, input: {
  version: number;
  summary: string;
  annotations: AnnotationDocumentV1;
}) => apiClient.put<EstimatePlanChangeRequest>(`/client/estimate-plan-change-requests/${encodeURIComponent(requestId)}`, input);

export const getEstimatePlanChangeRequests = (filters: { estimateId?: string; status?: "open" | "resolved" } = {}) => {
  const query = new URLSearchParams();
  if (filters.estimateId) query.set("estimateId", filters.estimateId);
  if (filters.status) query.set("status", filters.status);
  const suffix = query.size ? `?${query.toString()}` : "";
  return apiClient.get<EstimatePlanChangeRequestQueueItem[]>(`/estimate-plan-change-requests${suffix}`);
};

export const getEstimatePlanChangeRequest = (requestId: string) =>
  apiClient.get<EstimatePlanChangeRequestDetail>(`/estimate-plan-change-requests/${encodeURIComponent(requestId)}`);

export const updateEstimatePlanRequestTargets = (requestId: string, input: { version: number; targetDrawingIds: string[] }) =>
  apiClient.put<EstimatePlanChangeRequestDetail>(`/estimate-plan-change-requests/${encodeURIComponent(requestId)}/targets`, input);

export const resolveEstimatePlanPageRequest = (requestId: string, input: { version: number; note: string }) =>
  apiClient.post<EstimatePlanChangeRequestDetail>(`/estimate-plan-change-requests/${encodeURIComponent(requestId)}/resolve-page`, input);
