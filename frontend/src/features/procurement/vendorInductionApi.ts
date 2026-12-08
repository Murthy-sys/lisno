import { ApiError, apiClient, resolveApiUrl } from "../../api/client";
import type {
  VendorInductionAttachment,
  VendorInductionDraftSaveInput,
  VendorInductionPublishInput,
  VendorInductionPublicInspection,
  VendorInductionPublicSubmitInput,
  VendorInductionReopenInput,
  VendorInductionRequestInput,
  VendorInductionReviewInput,
  VendorInductionStaffDetail,
  VendorInductionSubmissionReceipt
} from "../../../../shared/knowledge/vendorInduction";

const staffPath = (vendorId: string) => `/procurement/vendor-inductions/${encodeURIComponent(vendorId)}`;
const publicOptions = { cache: "no-store" as const, referrerPolicy: "no-referrer" as const };

export const vendorInductionKeys = {
  all: ["private-vendor-inductions"] as const,
  scope: (actorId: string) => ["private-vendor-inductions", import.meta.env.VITE_API_URL ?? "/api/v1", actorId] as const,
  detail: (actorId: string, vendorId: string) => [...vendorInductionKeys.scope(actorId), vendorId] as const
};

export const getVendorInduction = (vendorId: string, signal?: AbortSignal) =>
  apiClient.get<VendorInductionStaffDetail>(staffPath(vendorId), { signal, showGlobalLoader: false });
export const saveVendorInductionDraft = (vendorId: string, input: VendorInductionDraftSaveInput) =>
  apiClient.put<VendorInductionStaffDetail>(`${staffPath(vendorId)}/draft`, input);
export const publishVendorInduction = (vendorId: string, input: VendorInductionPublishInput) =>
  apiClient.post<VendorInductionStaffDetail>(`${staffPath(vendorId)}/publish`, input);
export const requestVendorInduction = (vendorId: string, input: VendorInductionRequestInput) =>
  apiClient.post<VendorInductionStaffDetail>(`${staffPath(vendorId)}/requests`, input);
export const reviewVendorInduction = (vendorId: string, input: VendorInductionReviewInput) =>
  apiClient.post<VendorInductionStaffDetail>(`${staffPath(vendorId)}/reviews`, input);
export const reopenVendorInduction = (vendorId: string, input: VendorInductionReopenInput) =>
  apiClient.post<VendorInductionStaffDetail>(`${staffPath(vendorId)}/reopen`, input);
export const inspectPublicVendorInduction = (token: string) =>
  apiClient.postPublic<VendorInductionPublicInspection>("/vendor-induction/inspect", { token }, publicOptions);
export const submitPublicVendorInduction = (input: VendorInductionPublicSubmitInput) =>
  apiClient.postPublic<VendorInductionSubmissionReceipt>("/vendor-induction/submit", input, publicOptions);

// The induction link is the sole credential. Never attach a signed-in staff session.
export async function uploadPublicVendorInductionAttachment(token: string, questionId: string, file: File, signal?: AbortSignal): Promise<VendorInductionAttachment> {
  const body = new FormData(); body.append("token", token); body.append("questionId", questionId); body.append("file", file);
  const response = await fetch(resolveApiUrl(import.meta.env.VITE_API_URL ?? "/api/v1", "/vendor-induction/attachments"), {
    method: "POST", body, signal, redirect: "error", credentials: "omit", cache: "no-store", referrerPolicy: "no-referrer"
  });
  if (!response.ok) {
    const envelope = await response.json().catch(() => null);
    throw new ApiError(response.status, envelope?.error?.code ?? "UPLOAD_FAILED", envelope?.error?.message ?? "The document could not be uploaded.");
  }
  return (await response.json()).data as VendorInductionAttachment;
}
export const downloadStaffVendorInductionAttachment = (vendorId: string, attachmentId: string) =>
  apiClient.getBlob(`${staffPath(vendorId)}/attachments/${encodeURIComponent(attachmentId)}`, { maxBytes: 20 * 1024 * 1024 });

export const revealVendorInductionBanking = (vendorId: string, submissionId: string) =>
  apiClient.post<{ accountNumber: string }>(`${staffPath(vendorId)}/submissions/${encodeURIComponent(submissionId)}/banking`, {}, { cache: "no-store" });
