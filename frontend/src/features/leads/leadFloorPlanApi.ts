import { apiClient } from "../../api/client";
import type { LeadFloorPlanSummary } from "../../../../shared/projects/projectInitiation";

const path = (leadId: string) => `/leads/${encodeURIComponent(leadId)}/floor-plan`;

/** Uploads or replaces the lead's single floor plan (multipart field "file"). */
export async function uploadLeadFloorPlan(leadId: string, file: File): Promise<LeadFloorPlanSummary> {
  const body = new FormData();
  body.append("file", file);
  return (await apiClient.putMultipart<{ floorPlan: LeadFloorPlanSummary }>(path(leadId), body)).floorPlan;
}

/** Fetches the stored file through the authenticated endpoint; there is no public URL. */
export const downloadLeadFloorPlan = (leadId: string, signal?: AbortSignal) => apiClient.getBlob(path(leadId), { signal });

export const removeLeadFloorPlan = (leadId: string) => apiClient.delete<{ floorPlan: null }>(path(leadId));
